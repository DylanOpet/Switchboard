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
const UNAVAILABLE: &str = "I’m sorry, this person is not available.";
const INVITATION: &str =
    " If you would like to leave an additional message, please reply after the tone.";

#[test]
fn iphone_screening_then_mailbox_requires_the_second_prompt_and_its_own_beep() {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech("Remote", SCREENER, 1000, true);
    s.speech(
        "Assistant",
        "Hi, this is Avery. I’m calling about scheduling.",
        6000,
        true,
    );
    s.speech(
        "Remote",
        "Thanks, Jordan, please stay on the line.",
        19_000,
        true,
    );
    s.audio(30_000, 1, true, &tone(700., 0., 260));
    s.audio(30_100, 1, false, &[0; 4800]);
    assert_eq!(s.tick(30_500, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::Waiting);
    s.speech("Remote", UNAVAILABLE, 44_000, true);
    s.speech("Remote", INVITATION, 45_000, true);
    assert_eq!(s.tick(47_000, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::WaitingTone);
    assert!(s.take_script(47_100).is_none());
    s.audio(50_000, 1, true, &tone(660., 0., 260));
    assert_eq!(s.tick(50_010, 90), Action::Wait);
    s.audio(50_100, 1, false, &[0; 4800]);
    assert_eq!(s.tick(50_300, 90), Action::RequestMessage);
    assert_eq!(s.take_script(50_300).unwrap().as_str(), MESSAGE);
    s.audio(51_000, 1, true, &tone(660., 0., 260));
    s.audio(51_100, 1, false, &[0; 4800]);
    assert_eq!(s.tick(51_300, 90), Action::Wait);
    assert!(s.take_script(51_300).is_none());
}

fn waiting_after_screening() -> Listener {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech("Remote", SCREENER, 0, true);
    s.speech("Assistant", "Hi, this is Avery.", 6000, true);
    s.speech("Remote", "Thanks. Please stay on the line.", 14_000, true);
    assert_eq!(s.tick(20_000, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::Waiting);
    s
}

#[test]
fn split_courtesies_do_not_turn_a_screener_into_a_person() {
    let mut s = Listener::new(Some(MESSAGE));
    for (ms, role, words) in [
        (0, "Remote", SCREENER),
        (6000, "Assistant", "Hi, this is Avery."),
        (19_000, "Remote", "Thanks, Jordan Reed,"),
        (21_500, "Remote", "please stay on the line."),
        (44_000, "Remote", "I'm sorry."),
        (46_200, "Remote", "They're not available."),
        (49_200, "Remote", INVITATION),
    ] {
        assert_eq!(s.tick(ms, 90), Action::Wait);
        s.speech(role, words, ms, true);
    }
    assert_eq!(s.stage, Pickup::Voicemail);
    assert_eq!(s.tick(50_000, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::WaitingTone);
    s.simulated_beep(50_200);
    assert_eq!(s.tick(50_400, 90), Action::RequestMessage);
    let mut human = waiting_after_screening();
    human.speech("Remote", "Thanks, Avery.", 25_000, true);
    human.tick(30_000, 90);
    assert_eq!(human.stage, Pickup::Conversation);
}

#[test]
fn late_decline_cues_expire_and_hang_up_preference_never_sends() {
    let mut s = waiting_after_screening();
    s.speech("Remote", UNAVAILABLE, 44_000, false);
    s.speech("Remote", INVITATION, 63_000, false);
    s.simulated_beep(64_000);
    assert_eq!(s.tick(64_300, 90), Action::Wait);
    assert!(!s.stage.mailbox());
    let mut off = Listener::new(None);
    off.speech("Remote", SCREENER, 0, true);
    off.speech("Assistant", "Hi, this is Avery.", 5000, true);
    off.speech(
        "Remote",
        &format!("{UNAVAILABLE}{INVITATION}"),
        44_000,
        true,
    );
    off.simulated_beep(44_400);
    assert!(!off.on_tone_end(44_400));
    assert_eq!(
        off.tick(45_000, 90),
        Action::End("Voicemail detected · No message requested")
    );
    assert!(off.take_script(45_000).is_none());
}

#[test]
fn screening_result_can_arrive_in_separate_transcript_turns() {
    for (result, request, cue) in [
        (
            UNAVAILABLE,
            "If you'd like to leave an additional message,",
            "please reply after the tone.",
        ),
        (
            "This person isn't available.",
            "You can leave another message.",
            "Speak after the beep.",
        ),
        (
            "This person is unavailable.",
            "Please record an additional message",
            "at the tone.",
        ),
    ] {
        let mut s = waiting_after_screening();
        for (ms, line) in [(40_000, result), (43_000, request)] {
            s.speech("Remote", line, ms, true);
            assert_eq!(s.tick(ms + 2000, 90), Action::Wait);
            assert_eq!(s.stage, Pickup::Waiting);
        }
        s.speech("Remote", cue, 46_000, true);
        assert_eq!(s.tick(46_750, 90), Action::Wait);
        assert_eq!(s.stage, Pickup::WaitingTone);
        s.simulated_beep(47_000);
        assert_eq!(s.tick(47_200, 90), Action::RequestMessage);
        assert_eq!(s.take_script(47_300).unwrap().as_str(), MESSAGE);
    }
}

#[test]
fn partial_declines_names_menus_and_humans_never_authorize_a_message() {
    for phrase in [
        UNAVAILABLE,
        "Please reply after the tone.",
        "This person is not available. Record your name after the tone.",
        "This person is not available. Would you like to leave an additional message?",
        "This person is not available. Press 1 to leave an additional message after the tone.",
        "This person is not available. How can I help?",
    ] {
        let mut s = waiting_after_screening();
        s.speech("Remote", phrase, 44_000, true);
        s.simulated_beep(45_000);
        assert_eq!(s.tick(46_000, 90), Action::Wait, "{phrase}");
        assert!(s.take_script(46_050).is_none());
    }
    for human in ["Hello?", "Sorry, who is this?", "Please hold."] {
        let mut s = waiting_after_screening();
        s.speech("Remote", UNAVAILABLE, 44_000, true);
        s.speech("Remote", human, 46_000, true);
        s.tick(48_000, 90);
        s.speech("Remote", INVITATION, 50_000, true);
        s.simulated_beep(51_000);
        assert_eq!(s.tick(51_100, 90), Action::Wait);
        assert!(!s.stage.automated() && s.script.is_none(), "{human}");
    }
}

#[test]
fn ordinary_mailbox_still_works_and_a_live_pickup_cancels_a_screened_mailbox() {
    let mut direct = Listener::new(Some(MESSAGE));
    direct.speech(
        "Remote",
        "This person is unavailable. Please leave a message.",
        200,
        false,
    );
    direct.simulated_beep(1400);
    assert_eq!(direct.tick(1600, 90), Action::RequestMessage);

    let mut s = waiting_after_screening();
    s.speech(
        "Remote",
        &format!("{UNAVAILABLE}{INVITATION}"),
        44_000,
        true,
    );
    s.tick(45_000, 90);
    assert_eq!(s.stage, Pickup::WaitingTone);
    s.speech("Remote", "Hello?", 46_000, true);
    s.simulated_beep(47_000);
    assert!(!s.on_tone_end(47_000));
    assert_eq!(s.tick(48_000, 90), Action::Wait);
    assert_eq!(s.stage, Pickup::Conversation);
    assert!(s.take_script(48_000).is_none());
}

#[test]
fn screening_mailbox_cannot_send_without_a_clean_ending_tone() {
    let mut s = waiting_after_screening();
    s.speech(
        "Remote",
        &format!("{UNAVAILABLE}{INVITATION}"),
        44_000,
        true,
    );
    assert_eq!(s.tick(45_000, 90), Action::Wait);
    s.audio(46_000, 1, true, &tone(660., 0., 260));
    s.audio(46_100, 1, true, &tone(440., 480., 120));
    s.audio(46_200, 1, false, &[0; 4800]);
    assert_eq!(s.tick(46_500, 90), Action::Wait);
    assert_eq!(
        s.tick(66_500, 90),
        Action::End("No voicemail tone detected")
    );
    assert!(s.take_script(66_600).is_none());
}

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
        if answer == "For English press 1." {
            assert_eq!(c.view.row.pickup, Pickup::PhoneMenu);
        } else {
            assert!(
                matches!(c.view.row.pickup, Pickup::Conversation | Pickup::Hold),
                "{answer}"
            );
        }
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
        (440., 480., 160, false),
        (440., 0., 150, true),
        (440., 0., 70, false),
        (440., 0., 500, false),
        (425., 0., 150, false),
        (460., 0., 150, false),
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
        Action::End("No voicemail tone detected")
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

#[test]
fn announcements_do_not_authorize_speech_or_block_the_later_mailbox() {
    for greeting in [
        "We appreciate your patience and look forward to working with you.",
        "Please hold for the next available representative.",
        "Thank you for calling. To leave a message press one.",
        "Press 1 to leave a message after the beep.",
        "Your call is important to us.",
        "Our office is closed today.",
        "Here is a brief update from our team.",
    ] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", greeting, 1000, false);
        s.tick(7000, 90);
        s.audio(10_000, 1, true, &tone(440., 0., 160));
        s.audio(10_100, 1, false, &[0; 4800]);
        assert_eq!(s.tick(10_500, 90), Action::Wait, "{greeting}");
        assert!(!s.manual_ready(11_500));
        assert_eq!(s.tick(120_000, 90), Action::Wait);
        s.speech(
            "Remote",
            "At the tone, please record your message.",
            121_000,
            false,
        );
        s.speech(
            "Remote",
            "When finished recording, hang up or press pound for further options.",
            123_000,
            false,
        );
        s.tick(124_000, 90);
        assert_eq!(s.stage, Pickup::WaitingTone, "{greeting}");
        s.audio(125_000, 1, true, &tone(440., 0., 150));
        s.audio(125_100, 1, false, &[0; 4800]);
        assert!(s.on_tone_end(125_100));
        assert_eq!(s.take_script(125_100).unwrap().as_str(), MESSAGE);
    }
}

#[test]
fn low_beep_and_operator_button_require_a_recording_invitation() {
    let mut s = Listener::new(Some(MESSAGE));
    s.speech(
        "Remote",
        "Your call has been forwarded to voicemail.",
        0,
        false,
    );
    s.tick(750, 90);
    assert!(!s.manual_ready(900));
    s.audio(1100, 1, true, &tone(440., 0., 150));
    s.audio(1200, 1, false, &[0; 4800]);
    assert!(!s.on_tone_end(1200));
    assert_eq!(s.tick(1600, 90), Action::Wait);
    s.speech(
        "Remote",
        "Your call is important. Please hold.",
        3000,
        false,
    );
    assert_eq!(s.stage, Pickup::PhoneMenu);
    s.speech("Remote", "For a representative press one.", 30_000, true);
    s.speech("Remote", " At the tone, please record", 30_900, true);
    s.speech("Remote", " your message.", 31_500, true);
    s.tick(32_500, 90);
    assert!(s.manual_ready(32_500));
    s.audio(32_800, 1, true, &tone(440., 0., 150));
    s.audio(32_900, 1, false, &[0; 4800]);
    assert!(s.on_tone_end(32_900));
}

#[test]
fn real_person_after_menu_prevents_reactivation() {
    for hello in [
        "Hello?",
        "Reception, how can I help?",
        "Can you hear me?",
        "This is Alex speaking.",
    ] {
        let mut s = Listener::new(Some(MESSAGE));
        s.speech("Remote", "Thank you for calling. Please hold.", 1000, false);
        s.speech("Remote", hello, 30_000, false);
        s.speech("Remote", MAILBOX, 32_000, false);
        s.simulated_beep(33_000);
        assert_eq!(s.tick(34_000, 90), Action::Wait);
        assert!(s.script.is_none());
        assert!(!s.manual_ready(34_000));
    }
}

fn waiting_for_tone() -> (Call, tokio::sync::mpsc::Receiver<Control>) {
    let (tx, rx) = tokio::sync::mpsc::channel(4);
    let mut c = Call::new(&review(true), tokio::sync::watch::channel(false).0, tx);
    c.answer();
    assert!(c.request_voicemail().is_err());
    c.line("Remote", MAILBOX, 0, 0, false);
    c.tick(550);
    assert!(!c.snapshot().can_send_voicemail);
    c.tick(1200);
    assert!(c.snapshot().can_send_voicemail);
    (c, rx)
}

#[test]
fn operator_and_beep_share_a_single_dispatch() {
    for manual_first in [true, false] {
        let (mut c, mut rx) = waiting_for_tone();
        if manual_first {
            c.request_voicemail().unwrap();
        }
        c.listener.simulated_beep(1300);
        c.tick(1500);
        assert!(c.request_voicemail().is_err());
        assert!(!c.snapshot().can_send_voicemail);
        assert!(matches!(rx.try_recv(), Ok(Control::Voicemail)));
        assert!(rx.try_recv().is_err());
        let approved = c.listener.take_script(1500).unwrap();
        assert_eq!(approved.as_str(), review(true).voicemail_preview.unwrap());
        assert!(c.listener.take_script(1501).is_none());
        assert!(c.request_voicemail().is_err());
    }
}

#[test]
fn manual_dispatch_expires_and_rechecks_the_line() {
    for reason in [
        "person",
        "remote audio",
        "assistant audio",
        "late",
        "menu",
        "closed",
    ] {
        let (mut c, mut rx) = waiting_for_tone();
        c.request_voicemail().unwrap();
        assert!(matches!(rx.try_recv(), Ok(Control::Voicemail)));
        match reason {
            "person" => c.line("Remote", "Hello?", 1200, 1200, false),
            "remote audio" => c.listener.audio(1200, 1, true, &[]),
            "assistant audio" => c.listener.audio(1200, 0, true, &[]),
            "late" => c.tick(2500),
            "menu" => c.line(
                "Remote",
                "To mark your message urgent press two.",
                1200,
                1200,
                false,
            ),
            _ => c.line("Remote", "Mailbox is full.", 1200, 1200, false),
        }
        assert!(
            c.listener.take_script(c.view.row.elapsed).is_none(),
            "{reason}"
        );
    }
    let (mut c, _rx) = waiting_for_tone();
    c.person_answered().unwrap();
    assert!(c.request_voicemail().is_err());
    let mut c = screened();
    assert!(c.request_voicemail().is_err());
    let (mut c, _rx) = waiting_for_tone();
    c.listener = Listener::new(None);
    c.line("Remote", MAILBOX, 2000, 2000, false);
    c.tick(3000);
    assert!(c.request_voicemail().is_err());
}

#[test]
fn post_recording_menu_ends_call_without_keypress_or_delivery_claim() {
    for prompt in [
        "To review, re-record, or add to your message, press one.",
        "To mark your message urgent, press two.",
        "To send your message as is, press pound.",
        "Your message has been sent. To send a message to another subscriber",
    ] {
        let (mut c, mut rx) = waiting_for_tone();
        c.line("Assistant", "Mm-hmm.", 1800, 2000, false);
        c.tick(7000);
        for word in prompt.split_inclusive(' ') {
            c.line("Remote", word, 7100, 7200, true);
        }
        assert_eq!(c.view.row.pickup, Pickup::MailboxMenu);
        assert_eq!(c.view.row.phase, Phase::Ending);
        assert!(*c.stop.borrow());
        assert!(rx.try_recv().is_err());
        assert!(c.request_voicemail().is_err());
        c.finish_voicemail(Some(MESSAGE));
        assert_eq!(c.view.row.voicemail_status, Some(VoicemailStatus::NotSent));
        assert!(c.view.row.voicemail_line.is_none());
    }
}

#[test]
fn speech_before_the_tone_does_not_get_a_second_instruction_or_a_false_miss() {
    let (mut c, mut rx) = waiting_for_tone();
    let output = tone(310., 620., 20);
    c.line(
        "Assistant",
        "Hi, this is Avery, calling to confirm the cancellation.",
        1300,
        2600,
        true,
    );
    for packet in 0..120 {
        let now = 1300 + packet * 20;
        c.tick(now);
        c.listener.audio(now, 0, true, &output);
        if packet == 38 {
            c.listener.simulated_beep(now);
            assert!(!c.listener.on_tone_end(now));
        }
    }
    c.tick(4700);
    assert!(!c.can_send_voicemail());
    assert_eq!(c.view.row.pickup, Pickup::LeavingMessage);
    c.tick(10_050);
    c.line("Remote", "To review, re-record", 10_050, 10_350, true);
    assert_eq!(c.view.row.pickup, Pickup::MailboxMenu);
    assert!(rx.try_recv().is_err());
    c.finish_voicemail(Some(MESSAGE));
    assert_eq!(
        c.view.row.voicemail_status,
        Some(VoicemailStatus::Unverified)
    );
    assert!(c.view.row.speech_after_prompt);
}

#[test]
fn a_transcribed_prefix_is_incomplete_even_when_most_words_match() {
    let (mut c, _rx) = waiting_for_tone();
    c.request_voicemail().unwrap();
    assert!(c.listener.take_script(1200).is_some());
    c.listener.audio(1300, 0, true, &[1; 960]);
    c.line(
        "Assistant",
        "Please call me back at the office when you have",
        1400,
        1900,
        true,
    );
    c.tick(2500);
    c.finish_voicemail(Some(
        "Please call me back at the office when you have time.",
    ));
    assert_eq!(
        c.view.row.voicemail_status,
        Some(VoicemailStatus::Incomplete)
    );
}

#[test]
fn status_uses_only_speech_after_dispatch_and_never_saves_the_script() {
    for (speech, audio, expected) in [
        ("", false, VoicemailStatus::Unverified),
        ("Mm-hmm.", true, VoicemailStatus::Incomplete),
        ("Hi, this is Avery", true, VoicemailStatus::Incomplete),
        (MESSAGE, true, VoicemailStatus::Attempted),
        (MESSAGE, false, VoicemailStatus::Unverified),
    ] {
        let (mut c, _rx) = waiting_for_tone();
        c.request_voicemail().unwrap();
        assert!(c.listener.take_script(1200).is_some());
        if audio {
            c.listener.audio(1300, 0, true, &[1; 960]);
        }
        if !speech.is_empty() {
            c.line("Assistant", speech, 1500, 1800, true);
        }
        c.tick(2500);
        c.line("Remote", "Your message has been sent.", 2600, 2800, false);
        c.finish_voicemail(Some(MESSAGE));
        assert_eq!(c.view.row.voicemail_status, Some(expected));
        assert!(!serde_json::to_string(&c.view.row)
            .unwrap()
            .contains(MESSAGE));
    }
}
