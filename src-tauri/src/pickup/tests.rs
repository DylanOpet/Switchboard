use super::*;
#[test]
fn quiet_does_not_start_screening() {
    let mut s = Listener::default();
    assert_eq!(s.tick(125_000, 90), Action::Wait);
}

#[test]
fn fresh_speech_or_a_full_mailbox_cancels_dispatch() {
    for note in [
        "The mailbox is full.",
        "This mailbox cannot accept messages.",
        "Voicemail has not been set up.",
    ] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", MAILBOX, 50, false);
        s.speech("Remote", note, 1200, false);
        s.simulated_beep(1450);
        assert_eq!(
            s.tick(2300, 90),
            Action::End("Mailbox unavailable · No message requested")
        );
        assert!(s.take_script(2350).is_none());
    }
    for channel in [0, 1] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", MAILBOX, 50, false);
        s.simulated_beep(1200);
        assert_eq!(s.tick(1600, 90), Action::RequestMessage);
        s.audio(1640, channel, true, &[]);
        assert!(s.take_script(1700).is_none());
        assert_eq!(s.stage, Pickup::Conversation);
        assert_eq!(s.tick(100_000, 90), Action::Wait);
    }
}

#[test]
fn ordinary_dialogue_cannot_rearm_machine_automation() {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech("Assistant", "Good afternoon!", 50, false);
    s.speech("Remote", "Hi, this is Alex speaking.", 3000, true);
    assert_eq!(s.tick(4700, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::Conversation);
    s.speech("Remote", MAILBOX, 7000, false);
    s.speech("Remote", SCREENER, 9500, false);
    s.simulated_beep(10500);
    assert_eq!(s.tick(11000, 90), Action::Wait);
    assert_eq!(s.tick(120_000, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::Conversation);
}

use crate::{
    domain::{Review, Settings},
    tests::{new_call, review},
};
const SCREENER: &str =
    "Hi, if you record your name and reason for calling, I’ll see if this person is available.";
const MAILBOX: &str = "I can’t answer right now. Please leave a message after the tone.";
const MESSAGE: &str = "Hello. Please call tomorrow.";

fn screened() -> Call {
    let mut c = new_call();
    c.config.seconds = 1800;
    c.config.budget = 1.5;
    c.tick(1200);
    c.ringing();
    c.tick(3300);
    c.answer();
    c.line("Remote", "Hi, if you record your na", 0, 1600, true);
    c.tick(4200);
    c.line(
        "Remote",
        "me and reason for calling, I’ll see if this person is available.",
        1600,
        3200,
        true,
    );
    assert_eq!(c.view.row.pickup, Pickup::Screening);
    c.tick(8200);
    c.line("Assistant", "Hi, this is Avery.", 4900, 5500, true);
    c.tick(9000);
    c.listener.audio(9000, 0, true, &[]);
    c.tick(9000);
    assert_eq!(c.view.row.pickup, Pickup::Waiting);
    c
}

#[test]
fn countdown_only_for_quiet_after_screening() {
    let mut c = screened();
    assert_eq!(c.view.screening_remaining, Some(90));
    c.tick(39_000);
    assert_eq!(c.view.screening_remaining, Some(60));
    c.line(
        "Context",
        "Please hold. Leave a message after the tone.",
        39_000,
        39_000,
        false,
    );
    c.tick(69_000);
    assert_eq!(c.view.screening_remaining, Some(30));
    c.tick(98_999);
    assert_eq!(c.view.row.phase, Phase::Connected);
    c.tick(99_000);
    assert_eq!(c.view.row.phase, Phase::Ending);
    assert_eq!(c.view.row.reason, "No answer after screening");
    assert_eq!(c.view.row.remote_turns, 1);
    assert_eq!(c.view.row.assistant_turns, 1);
    assert!(*c.stop.borrow());
}

#[test]
fn no_screening_timeout_for_a_person_silence_or_hold() {
    for answer in [
        "Hello?",
        "Please hold while I check.",
        "Thanks for calling. How may I help you?",
        "Yeah, who is this?",
        "Give me a moment.",
        "For English press 1.",
    ] {
        let mut c = screened();
        c.tick(12_000);
        c.line("Remote", answer, 12000, 12000, true);
        c.tick(14_000);
        assert!(
            matches!(c.view.row.pickup, Pickup::Conversation | Pickup::Hold),
            "{answer}"
        );
        assert!(c.view.screening_remaining.is_none());
        c.tick(18_000);
        c.line("Remote", SCREENER, 18000, 18000, false);
        c.listener.simulated_beep(18000);
        c.tick(1_799_999);
        assert_eq!(c.view.row.phase, Phase::Connected);
        c.tick(1_800_000);
        assert_eq!(c.view.row.phase, Phase::Ending);
        assert!(!c.view.row.reason.contains("screening"));
    }
    let mut c = new_call();
    c.answer();
    c.line("Assistant", SCREENER, 0, 100, true);
    c.tick(140_000);
    assert_eq!(c.view.row.phase, Phase::Connected);
    assert!(c.view.screening_remaining.is_none());
}

#[test]
fn screening_does_not_overrule_audio_followup_or_manual_choices() {
    let mut c = screened();
    c.tick(10_000);
    c.line(
        "Remote",
        "Thanks. Please stay on the line.",
        10_000,
        10_000,
        false,
    );
    c.tick(17_000);
    assert_eq!(c.view.screening_remaining, Some(83));
    c.listener.audio(80_000, 1, true, &[]);
    c.tick(100_000);
    assert_eq!(c.view.screening_remaining, Some(70));
    c.listener.keep_waiting();
    c.tick(1_000_000);
    assert!(c.view.screening_remaining.is_none());
    assert_eq!(c.view.row.phase, Phase::Connected);
    assert!(c.queue_transfer(Some("+14155550163")).is_err());
    assert!(c.request_callback().is_err());
    c.person_answered().unwrap();
    assert!(c.person_answered().is_err());
    c.line("Remote", MAILBOX, 1_001_000, 1_001_000, false);
    assert_eq!(c.view.row.pickup, Pickup::Conversation);
    assert!(c.listener.script.is_none());
    let mut c = screened();
    c.config.screening_seconds = 0;
    c.tick(1_700_000);
    assert_eq!(c.view.row.phase, Phase::Connected);
    c.tick(1_800_000);
    assert_eq!(c.view.row.phase, Phase::Ending);
}

#[test]
fn only_supported_screening_intervals_and_old_configs_are_accepted() {
    let mut data = serde_json::to_value(Settings::default()).unwrap();
    data.as_object_mut().unwrap().remove("screeningSeconds");
    data["seconds"] = 1800.into();
    data["budget"] = 1.5.into();
    let config: Settings = serde_json::from_value(data).unwrap();
    assert_eq!(config.screening_seconds, 90);
    assert_eq!(config.seconds, 1800);
    assert_eq!(config.budget, 1.5);
    for n in [0, 1, 44, 45, 60, 90, 300, 301] {
        assert_eq!(
            Settings {
                screening_seconds: n,
                ..config.clone()
            }
            .validate()
            .is_ok(),
            n == 0 || (45..=300).contains(&n)
        );
    }
}

fn tone(hz: f32, other: f32, ms: usize) -> Vec<u8> {
    (0..24 * ms)
        .flat_map(|i| {
            let t = std::f32::consts::TAU * i as f32 / 24000.;
            let v = ((t * hz).sin() + (t * other).sin()) * 6000.;
            (v as i16).to_le_bytes()
        })
        .collect()
}

#[test]
fn real_pcm_tone_end_required_no_false_dtmf_ringback_or_clicks() {
    for (hz, second, ms, ok) in [
        (440., 480., 500, false),
        (697., 1209., 200, false),
        (900., 0., 35, false),
        (880., 0., 1600, false),
        (2300., 0., 150, false),
        (0., 0., 300, false),
        (800., 0., 200, true),
        (1000., 0., 420, true),
        (1400., 0., 300, true),
    ] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", MAILBOX, 80, false);
        assert_eq!(s.tick(900, 90), Action::Wait);
        for chunk in tone(hz, second, ms).chunks(386) {
            s.audio(2000, 1, true, chunk);
        }
        assert_eq!(
            s.tick(2200, 90),
            Action::Wait,
            "Must wait for the tone to finish"
        );
        s.audio(2300, 1, false, &[0; 4800]);
        assert_eq!(
            s.tick(2600, 90) == Action::RequestMessage,
            ok,
            "{hz} + {second}, {ms}ms"
        );
        assert_eq!(s.tick(2900, 90), Action::Wait);
    }
}

#[test]
fn tone_alone_never_prompts_speech_including_during_screening() {
    for text in [
        "",
        SCREENER,
        "Please say your name after the tone.",
        "I may need to check my voicemail.",
        "Please hold while I check.",
    ] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", text, 1000, false);
        s.audio(2000, 1, true, &tone(1000., 0., 300));
        s.audio(2100, 1, false, &[0; 4800]);
        assert_eq!(s.tick(3000, 90), Action::Wait);
        assert!(s.take_script(3000).is_none());
        assert!(!s.stage.mailbox(), "{text}");
    }
}

#[test]
fn no_message_before_tone_or_on_abandoned_request() {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech("Remote", SCREENER, 10, false);
    s.simulated_beep(800);
    s.speech("Remote", MAILBOX, 1600, false);
    assert_eq!(
        s.tick(2300, 90),
        Action::Wait,
        "A screening tone cannot count for voicemail"
    );
    s.audio(2400, 0, true, &tone(1000., 0., 300));
    s.audio(2600, 0, false, &[0; 4800]);
    assert_eq!(s.tick(3000, 90), Action::Wait);
    assert_eq!(
        s.tick(22_400, 90),
        Action::End("No voicemail tone detected · No message sent")
    );
    assert!(s.take_script(22400).is_none());
    let mut off = Listener::new(None);
    off.speech("Remote", MAILBOX, 2100, false);
    off.simulated_beep(2400);
    assert_eq!(
        off.tick(2700, 90),
        Action::End("Voicemail detected · No message requested")
    );
    let mut c = screened();
    c.line("Remote", MAILBOX, 11000, 11000, false);
    c.tick(12_000);
    c.person_answered().unwrap();
    c.listener.simulated_beep(14_000);
    c.tick(95_000);
    assert_eq!(c.view.row.pickup, Pickup::Conversation);
    assert_eq!(c.view.row.phase, Phase::Connected);
}

#[test]
fn delayed_prompt_and_buffered_voice_allow_one_attempt_without_playback_claim() {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech("Remote", "Sorry, I can’t answer. Please leave", 1000, true);
    s.simulated_beep(1600);
    s.speech("Remote", " a message after the tone.", 1800, true);
    assert_eq!(s.tick(2450, 90), Action::RequestMessage);
    assert_eq!(s.take_script(2450).unwrap().as_str(), MESSAGE);
    assert!(s.take_script(2500).is_none());
    s.audio(3000, 0, true, &vec![1; 48 * 6000]);
    assert_eq!(s.stage, Pickup::LeavingMessage);
    assert_eq!(s.tick(9000, 90), Action::Wait);
    assert_eq!(
        s.tick(12500, 90),
        Action::End("Voicemail attempted · Delivery unconfirmed")
    );
}

#[test]
fn mailbox_queue_cannot_redial_or_replace_an_approved_script() {
    let r = review(true);
    let r = Review::new(r.draft, r.config).unwrap();
    let (tx, mut rx) = tokio::sync::mpsc::channel(1);
    let mut c = Call::new(&r, tokio::sync::watch::channel(false).0, tx);
    c.answer();
    c.line("Remote", MAILBOX, 0, 0, false);
    c.tick(2000);
    assert!(rx.try_recv().is_err());
    c.listener.simulated_beep(3100);
    c.tick(3200);
    assert!(matches!(rx.try_recv(), Ok(Control::Voicemail)));
    assert!(c.person_answered().is_err());
    let message = c.listener.take_script(3300).unwrap();
    assert_eq!(message.as_str(), r.voicemail_preview.as_deref().unwrap());
    c.listener.simulated_beep(4000);
    c.tick(4200);
    assert!(rx.try_recv().is_err());
    c.tick(16_000);
    assert_eq!(c.view.row.phase, Phase::Ending);
    assert!(c.view.row.reason.contains("No retry"));
    assert!(!serde_json::to_string(&c.view.row)
        .unwrap()
        .contains(message.as_str()));
}
