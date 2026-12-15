use crate::{
    domain::*,
    live, profile,
    setup::{Check, Preferences, Service},
    storage::Db,
    vault::Secrets,
};
use std::{
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};
use tokio::sync::{mpsc, watch};

pub type Shared = Arc<Mutex<Engine>>;
pub struct Engine {
    pub db: Db,
    pub dir: PathBuf,
    pub review: Option<Review>,
    pub current: Option<Call>,
    pub credential_revisions: [u64; 2],
}
pub fn lock(s: &Shared) -> MutexGuard<'_, Engine> {
    s.lock().unwrap_or_else(|e| e.into_inner())
}
impl Engine {
    pub fn save_setup(&mut self, prefs: Preferences) -> Result<Preferences> {
        self.available()?;
        self.db.save_setup(&prefs)?;
        self.review = None;
        Ok(prefs)
    }

    pub fn credentials_changing(&mut self, slot: &str) -> Result<()> {
        // A vault write can succeed even if clearing the clipboard fails.
        // Invalidate first, including checks still awaiting a network reply.
        let service = match slot {
            "openai" => Service::Openai,
            "sip-user" | "sip-password" => {
                // The operator verified a specific trunk. Its replacement must
                // never inherit authorization, including across app restarts.
                let mut config = self.db.config()?;
                if config.verified {
                    config.verified = false;
                    self.db.configure(&config)?;
                }
                Service::Sip
            }
            _ => return Err("Unknown credential.".into()),
        };
        let revision = &mut self.credential_revisions[service as usize];
        *revision = revision.wrapping_add(1);
        self.review = None;
        Ok(())
    }

    pub fn checked(&self, service: Service, revision: u64, result: Check) -> Check {
        if revision == self.credential_revisions[service as usize] {
            result
        } else {
            Check::inconclusive("Credentials changed during the check. Check again.")
        }
    }

    pub fn available(&self) -> Result<()> {
        if self
            .current
            .as_ref()
            .is_some_and(|c| c.view.row.phase.busy())
        {
            return Err("A call is already in progress.".into());
        }
        Ok(())
    }
    pub fn clear_to_dial(&self) -> Result<()> {
        self.available()?;
        if self
            .db
            .history()?
            .iter()
            .any(|r| r.live && (r.phase == Phase::Uncertain || r.phase.busy()))
        {
            return Err("A previous call may still be active. Check your carrier, then resolve the entry in History.".into());
        }
        Ok(())
    }
    pub fn start(
        &mut self,
        token: &str,
        confirmed: bool,
        consent: bool,
        fields: &[profile::Field],
        auto_handoff: bool,
        scenario: Option<Rehearsal>,
    ) -> Result<(Snapshot, Worker)> {
        let mut review = self.review.take().ok_or("Review the call first.")?;
        review.authorize(token, confirmed, consent)?;
        review.check_fields(fields)?;
        self.available()?;
        if review.draft.live && scenario.is_some() {
            return Err("Review a simulation to rehearse a handoff.".into());
        }
        review.rehearsal = scenario.unwrap_or_default();
        if let Some(example) = review.rehearsal.example() {
            review.draft.destination = example.destination;
            review.draft.objective = example.objective;
        }
        let secrets = if review.draft.live {
            self.clear_to_dial()?;
            let mut secrets = Secrets::load()?;
            let saved = profile::read()?;
            secrets.details = saved.context(&review.profile.revision, fields)?;
            review
                .handoff
                .verify(auto_handoff, &saved, &review.config)?;
            Some(secrets)
        } else {
            if auto_handoff {
                return Err("Live handoff is unavailable in simulation.".into());
            }
            None
        };
        let (stop, stopped) = watch::channel(false);
        let (controls, rx) = mpsc::channel(12);
        let call = Call::new(&review, stop, controls);
        let view = call.snapshot();
        self.db.put(&view.row)?;
        self.current = Some(call);
        Ok((
            view,
            Worker {
                review,
                rx,
                stopped,
                secrets,
            },
        ))
    }
    pub fn call(&mut self) -> &mut Call {
        self.current
            .as_mut()
            .expect("Active worker owns current call")
    }
}
pub struct Worker {
    pub review: Review,
    pub rx: mpsc::Receiver<Control>,
    pub stopped: watch::Receiver<bool>,
    pub secrets: Option<Secrets>,
}
pub struct Finish(pub Phase, pub String);
pub fn launch(state: Shared, mut worker: Worker) {
    let clock = Instant::now();
    let key = lock(&state).call().view.row.id.clone();
    let t = state.clone();
    tauri::async_runtime::spawn(async move {
        let mut ticks = tokio::time::interval(Duration::from_millis(100));
        loop {
            ticks.tick().await;
            let mut g = lock(&t);
            let Some(call) = g
                .current
                .as_mut()
                .filter(|c| c.view.row.id == key && c.view.row.phase.busy())
            else {
                break;
            };
            call.tick(clock.elapsed().as_millis() as u64)
        }
    });
    tauri::async_runtime::spawn(async move {
        // Keep only the project key for an opted-in, live recap. Never reload SIP or profile data.
        let recap_key = worker.secrets.as_ref().and_then(|s| {
            lock(&state)
                .db
                .setup()
                .ok()?
                .auto_recap
                .then(|| s.api.clone())
        });
        let Finish(phase, msg) = if let Some(keys) = worker.secrets.take() {
            live::run(&state, &mut worker, keys).await
        } else {
            simulate(&state, &mut worker).await
        };
        let mut g = lock(&state);
        let c = g.call();
        c.tick(clock.elapsed().as_millis() as u64);
        let row = &mut c.view.row;
        row.phase = phase;
        c.view.capturing = false;
        if !msg.is_empty() {
            if !row.reason.is_empty() {
                row.reason.push_str(" · ")
            }
            row.reason.push_str(&msg);
        }
        if let Some(usage) = row.usage.filter(|_| row.finalized) {
            row.estimate = usage * VOICE_RATE / 60.
                + c.config.carrier_rate
                    * row
                        .connected
                        .map_or(0., |t| row.elapsed.saturating_sub(t) as f64 / 1000.)
                    / 60.;
        }
        let row = row.clone();
        if let Err(e) = g.db.put(&row) {
            g.call().view.notice = e;
        }
        if let Some(api) = recap_key {
            let id = row.id;
            if let Some(input) = crate::recap::prepare(g.call()) {
                crate::recap::launch(state.clone(), id, input, api);
            }
        }
    });
}

#[cfg(test)]
#[tokio::test]
async fn rehearsal_has_no_credentials_dial_path_or_private_details() {
    use crate::tests::{engine, review};
    for scenario in [
        Rehearsal::Answered,
        Rehearsal::Unavailable,
        Rehearsal::RequiresCallerId,
    ] {
        let mut g = engine();
        let r = review(false);
        g.review = Some(r.clone());
        let (initial, mut w) = g
            .start(&r.token, true, false, &[], false, Some(scenario))
            .unwrap();
        assert!(w.secrets.is_none() && initial.detail_options.is_empty() && !initial.row.live);
        g.call().answer();
        g.call().tick(32_000);
        let state = Arc::new(Mutex::new(g));
        let finish = tokio::time::timeout(Duration::from_secs(1), simulate(&state, &mut w))
            .await
            .unwrap();
        assert_eq!(finish.0, Phase::Ended);
        let view = lock(&state).call().snapshot();
        assert_eq!(view.row.transfer, scenario == Rehearsal::Answered);
        assert!(view.row.session.is_none());
        assert_eq!(
            view.lines.iter().any(|l| l.text.contains("extension")),
            scenario == Rehearsal::RequiresCallerId
        );
        assert_eq!(
            view.lines
                .iter()
                .any(|l| l.text.contains("Would you mind calling")),
            scenario == Rehearsal::Unavailable
        );
        assert!(view.lines.iter().any(|l| l.text.contains("super valid")));
        let live = review(true);
        let mut reject = engine();
        reject.review = Some(live.clone());
        assert!(reject
            .start(&live.token, true, false, &[], false, Some(scenario))
            .is_err());
        assert!(reject.current.is_none());
    }
}

async fn simulate(state: &Shared, w: &mut Worker) -> Finish {
    let mut opening = w.review.intro.clone();
    if w.review.draft.topic.is_empty() {
        opening.push_str(if w.review.draft.objective == DEMO {
            " I’m calling to check on an oil change for Friday afternoon."
        } else {
            " This is a simulated call."
        });
    }
    let scenario = w.review.rehearsal;
    let example = scenario.example();
    let duration = example.as_ref().map_or(39, |e| e.duration);
    let script = if let Some(example) = example {
        example
            .lines
            .into_iter()
            .map(|line| {
                (
                    line.ms / 1000,
                    if line.role == "Remote" {
                        "Remote"
                    } else {
                        "Assistant"
                    },
                    line.text,
                )
            })
            .collect()
    } else if scenario != Rehearsal::Conversation {
        let h = &w.review.handoff;
        let mut lines = vec![(0, "Assistant", opening)];
        if scenario == Rehearsal::RequiresCallerId {
            lines.push((
                5,
                "Remote",
                "We need a call from the personal phone number we have on file.".into(),
            ));
            lines.push((9, "Assistant", h.direct.clone()));
            lines.push((
                15,
                "Remote",
                "Use the main line and ask for extension two.".into(),
            ));
            lines.push((
                19,
                "Assistant",
                "Extension two. Thanks for your help!".into(),
            ));
        } else {
            lines.push((
                5,
                "Remote",
                "I’m sorry, but I need to speak to the person you’re calling for directly.".into(),
            ));
            lines.push((9, "Assistant", h.offer.clone()));
            lines.push((15, "Remote", "Yes, please.".into()));
            if scenario == Rehearsal::Unavailable {
                lines.push((
                    21,
                    "Assistant",
                    format!("Sorry, I couldn’t get the call through. {}", h.callback),
                ));
                lines.push((27, "Remote", "Sure, we can call the number on file.".into()));
            }
        }
        lines
    } else if w.review.draft.objective == DEMO {
        vec![(0,"Assistant",opening),
 (7,"Remote","Hi there, thanks for calling Northside Auto. Let me check our schedule for this Friday afternoon. One moment please.".into()),
 (16,"Remote","We have an opening at 2:30 PM this Friday. Would you like me to book that for you?".into()),
 (21,"Assistant","Thanks. I’m only checking availability today. I’ll pass that time along.".into()),
 (28,"Remote","Of course. Just give us a call when you’re ready.".into()),
 (33,"Assistant","Will do. Thanks for your help. Goodbye!".into())]
    } else {
        vec![
            (0, "Assistant", opening),
            (
                5,
                "Remote",
                "I can hear you. What would you like to test?".into(),
            ),
            (
                10,
                "Assistant",
                "Just checking that we can hear each other clearly.".into(),
            ),
            (
                17,
                "Remote",
                "Message received. This is a rehearsal. No external action has been taken.".into(),
            ),
            (
                24,
                "Assistant",
                "Thank you. I’ll wait for any final instructions.".into(),
            ),
        ]
    };
    let mut next = 0;
    let mut ticks = tokio::time::interval(Duration::from_millis(80));
    loop {
        tokio::select! {
            biased;
            _ = w.stopped.changed() => return Finish(Phase::Ended, String::new()),
            Some(cmd) = w.rx.recv() => {
                let mut e = lock(state);
                let c = e.call();
                let ms = c.view.row.elapsed.saturating_sub(c.view.row.connected.unwrap_or_default());
                match cmd {
                    Control::Instruction(s) => {
                        c.line("Operator", &s, ms, ms, false);
                        c.line("Assistant", "Instruction received for this rehearsal.", ms, ms, false);
                        c.view.notice.clear();
                    }
                    Control::Tone(_) => c.view.notice = "Simulated keypad tone sent.".into(),
                    Control::Detail(_, _) | Control::Callback => continue,
                    Control::Transfer(_) => {
                        c.view.row.transfer = true;
                        return Finish(Phase::Ended, "Simulated transfer".into())
                    }
                }
            }
            _ = ticks.tick() => {
                let mut e = lock(state);
                let c = e.call();
                let ms = c.view.row.elapsed;
                if ms >= 650 { c.ringing() }
                if ms >= 2400 { c.answer() }
                if let Some(start) = c.view.row.connected {
                    let t = ms.saturating_sub(start);
                    while next < script.len() && t >= script[next].0 * 1000 {
                        let (s, role, ref text) = script[next];
                        c.line(role, text, s * 1000, s * 1000, false);
                        next += 1
                    }
                    if next > 0 {
                        let (s, role, _) = script[next - 1];
                        let age = (t - s * 1000) as f64 / 1000.;
                        let envelope = (age * 1.75).sin().abs().powi(2) * (1. - age / 6.2).max(0.).sqrt();
                        let amplitude = (envelope * (68. + 29. * (age * 17.).sin())) as u8;
                        c.level(usize::from(role == "Remote"), amplitude)
                    }
                    match scenario {
                        Rehearsal::Answered if t >= 20_000 => {
                            c.view.row.transfer=true;
                            return Finish(Phase::Ended, "Simulated answer · Assistant stepped off".into())
                        }
                        Rehearsal::Unavailable if t >= 31_000 =>
                            return Finish(Phase::Ended, "Simulated missed transfer · Callback requested".into()),
                        Rehearsal::RequiresCallerId if t >= 23_000 =>
                            return Finish(Phase::Ended, "Simulated direct call required".into()),
                        Rehearsal::Answered | Rehearsal::Unavailable if (16_000..21_000).contains(&t) =>
                            c.view.notice="Simulated ringing · No phone connection".into(),
                        Rehearsal::Unavailable if t >= 21_000 =>
                            c.view.notice="Simulated no answer · Offering a callback".into(),
                        _ if t >= duration*1000 => return Finish(Phase::Ended, "Simulation complete".into()),
                        _ => {}
                    }
                }
            }
        }
    }
}
