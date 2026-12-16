//! Offline, fictional scenarios shared by the desktop and browser rehearsals.
use crate::{domain::*, engine::Engine, profile::Profile};
use serde::Deserialize;
use tokio::sync::{mpsc, watch};

#[derive(Deserialize)]
pub struct Example {
    pub destination: String,
    pub objective: String,
    pub duration: u64,
    pub lines: Vec<Line>,
}

impl Rehearsal {
    pub fn example(self) -> Option<Example> {
        let key = match self {
            Self::Appointment => "appointment",
            Self::Billing => "billing",
            Self::Support => "support",
            Self::Inquiry => "inquiry",
            _ => return None,
        };
        let mut examples: std::collections::HashMap<String, Example> =
            serde_json::from_str(include_str!("../../src/scenarios.json"))
                .expect("bundled examples");
        examples.remove(key)
    }
}

impl Engine {
    // No dial path. Accept an enum only, never review data or an arbitrary transcript.
    pub fn example(&mut self, scenario: Rehearsal) -> Result<Snapshot> {
        self.available()?;
        if self.current.as_ref().is_some_and(|c| {
            c.view.row.live
                || (!c.view.row.saved
                    && c.view
                        .lines
                        .iter()
                        .any(|l| matches!(l.role.as_str(), "Operator" | "Context")))
        }) {
            return Err("Choose New call before opening a different simulation.".into());
        }
        let sample = scenario.example().ok_or("Choose a summary example.")?;
        let review = Review::with_profile(
            Draft {
                live: false,
                destination: sample.destination,
                objective: sample.objective,
                voice: "marin".into(),
                topic: String::new(),
                voicemail: Default::default(),
                record: false,
                omit_recording_notice: false,
            },
            Settings::default(),
            &Profile::default(),
        )?;
        let mut call = Call::new(&review, watch::channel(false).0, mpsc::channel(1).0);
        for l in sample.lines {
            call.line(&l.role, &l.text, l.ms, l.ms, false);
        }
        let row = &mut call.view.row;
        row.connected = Some(2400);
        row.elapsed = 2400 + sample.duration * 1000;
        row.phase = Phase::Ended;
        row.reason = "Simulation complete".into();
        self.db.put(row)?;
        let view = call.snapshot();
        self.review = None;
        self.current = Some(call);
        Ok(view)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn offline_examples_have_no_secrets_or_routing() {
        let mut e = crate::tests::engine();
        for scenario in [
            Rehearsal::Appointment,
            Rehearsal::Support,
            Rehearsal::Inquiry,
            Rehearsal::Billing,
        ] {
            let s = e.example(scenario).unwrap();
            assert!(!s.row.live && !s.row.recording && !s.row.saved && s.row.session.is_none());
            assert_eq!(s.row.phase, Phase::Ended);
            assert_eq!(s.lines.len(), 4);
            assert!(e.db.transcript(&s.row.id).is_err());
            assert!(s.lines.last().unwrap().ms < s.row.elapsed);
        }
        assert!(e.example(Rehearsal::Conversation).is_err());
        e.current = Some(crate::tests::new_call());
        e.call().view.row.phase = Phase::Ended;
        assert!(e.example(Rehearsal::Appointment).is_err());
    }
}
