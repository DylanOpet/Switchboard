//! Offline replay through the real sideband event handler. No socket, secrets or store.
//! The optional private fixture stays on the operator's machine.
use super::*;
use base64::{engine::general_purpose::STANDARD, Engine as _};
use tokio::sync::{mpsc, watch};

// Representative transcript fragments, with no names, contact info or patient data.
// The WAV contains audio only. These simulate the timing of the ASR events.
const GREETING: &[(u64, &str)] = &[
    (3000, "We appreciate your patience"),
    (5400, " and look forward to working with you."),
    (19500, "Thank you for calling."),
    (25000, "You have reached our downtown location."),
    (28500, "We are currently assisting another caller."),
    (30400, "Please lea"),
    (31100, "ve a message with your full name"),
    (33100, " and contact information."),
    (37600, "Have a wonderful day."),
    (41000, "At the tone, please record"),
    (42500, " your message."),
    (44600, "When you have finished recording,"),
    (46200, " simply hang up, or press pound"),
    (48200, " for further options."),
    (55000, "At the tone, please record your message."),
    (58000, "When you have finished recording, simply hang up"),
    (62000, " or press pound for further options."),
    (71100, "To review, re-"),
    (71800, "record, or add to your message, press one."),
    (74200, "To mark your message urgent, press two."),
    (80600, "To send your message as is, press pound."),
    (
        86000,
        "To review, re-record, or add to your message, press one.",
    ),
    (
        101000,
        "To review, re-record, or add to your message, press one.",
    ),
    (117000, "Your message has been sent."),
    (
        119000,
        "To send a message to another subscriber, press one.",
    ),
];

#[derive(Clone, Copy, PartialEq)]
enum Window {
    First,
    Repeat,
    Missed,
    AlreadySpeaking,
}

fn replay(pcm: &[u8], packet_ms: usize, window: Window, output: &[u8]) -> Vec<u64> {
    let mut review = review(true);
    review.config.seconds = 1800;
    review.config.budget = 1.5;
    review.draft.voicemail.mode = crate::voicemail::Mode::Custom;
    review.draft.voicemail.message =
        "Please cancel the visit and all remaining appointments. Thank you.".into();
    let review = Review::new(review.draft, review.config).unwrap();
    let (tx, mut rx) = mpsc::channel(4);
    let mut c = Call::new(&review, watch::channel(false).0, tx);
    let mut pending = HashMap::new();
    receive(&mut c, json!({"type":"transport.answered"}));
    let mut prompts = GREETING.to_vec();
    if window == Window::AlreadySpeaking {
        // The mailbox did not ask a second time. The assistant was already
        // speaking when the recording beep finished.
        prompts.retain(|(at, _)| *at < 49_000);
        prompts.push((75_000, "To review, re-record"));
    }
    let mut script = prompts.iter().peekable();
    let mut commands = vec![];
    let mut output = output.chunks(packet_ms * 48);
    let mut stopped_at = None;
    for (index, packet) in pcm.chunks(packet_ms * 48).enumerate() {
        let ms = ((index + 1) * packet_ms) as u64;
        c.tick(ms);
        while let Some(&&(at, text)) = script.peek() {
            if at > ms {
                break;
            }
            script.next();
            let part = json!({"type":"session.input_transcript.delta","delta":text,"start_ms":at,"end_ms":at+1});
            assert!(matches!(
                event(&mut c, &part, &mut pending, &mut None),
                Outcome::Continue
            ));
        }
        let mask_first =
            matches!(window, Window::Repeat | Window::Missed) && ms > 49_300 && ms <= 49_850;
        let mask_second = window == Window::Missed && ms > 62_050 && ms <= 62_600;
        let data = if mask_first || mask_second {
            vec![0; packet.len()]
        } else {
            packet.to_vec()
        };
        let frame = json!({"type":"session.input_audio.append","audio":STANDARD.encode(&data),"event_id":format!("f-{index}")});
        if let Outcome::Send(msg) = event(&mut c, &frame, &mut pending, &mut None) {
            commands.push((ms, msg));
        }
        if let Some(samples) = output.next() {
            let frame = json!({"type":"session.output_audio.delta","delta":STANDARD.encode(samples),"end_ms":ms});
            assert!(matches!(
                event(&mut c, &frame, &mut pending, &mut None),
                Outcome::Continue
            ));
        }
        while let Ok(cmd) = rx.try_recv() {
            if let Some(msg) = send_control(&mut c, cmd, &mut pending) {
                commands.push((ms, msg));
            }
        }
        if *c.stop.borrow() {
            stopped_at.get_or_insert(ms);
            assert!(!c.can_send_voicemail());
        }
    }
    if window == Window::Missed {
        // A spurious utterance followed by a review menu or even a "sent"
        // announcement cannot count as a successful prepared voicemail.
        assert_eq!(c.view.row.pickup, crate::pickup::Pickup::MailboxMenu);
        assert!(matches!(stopped_at, Some(71800..=72000)));
        assert!(commands.is_empty());
        c.finish_voicemail(review.voicemail_preview.as_deref());
        assert_eq!(
            c.view.row.voicemail_status,
            Some(crate::pickup::VoicemailStatus::NotSent)
        );
        eprintln!("Both beeps masked: no commands, stopped for review menu at {stopped_at:?} ms, not sent");
    }
    if window == Window::AlreadySpeaking {
        assert!(commands.is_empty(), "Must not cue a duplicate message");
        assert!(
            matches!(stopped_at, Some(75_000..=75_200)),
            "Unexpected stop at {stopped_at:?}"
        );
        assert_eq!(c.view.row.pickup, crate::pickup::Pickup::MailboxMenu);
        c.finish_voicemail(review.voicemail_preview.as_deref());
        assert_eq!(
            c.view.row.voicemail_status,
            Some(crate::pickup::VoicemailStatus::Unverified)
        );
        assert!(c.view.row.speech_after_prompt);
    }
    for (_, msg) in &commands {
        assert_eq!(msg["type"], "session.instructions.append");
        assert!(msg["content"].as_str().unwrap().ends_with(&format!(
            "<say>{}</say>",
            review.voicemail_preview.as_deref().unwrap()
        )));
    }
    commands.into_iter().map(|(ms, _)| ms).collect()
}

fn assert_one_cue(pcm: &[u8]) {
    for packet_ms in [20, 80, 100, 200] {
        for (first, start, latest) in [(true, 49_530, 50_100), (false, 62_270, 62_950)] {
            let window = if first { Window::First } else { Window::Repeat };
            let cues = replay(pcm, packet_ms, window, &[]);
            eprintln!("Packet {packet_ms} ms, first beep enabled {first}, dispatch (ms) {cues:?}");
            assert_eq!(cues.len(), 1, "Expected exactly one instruction");
            assert!(
                (start..=latest).contains(&cues[0]),
                "Cue outside the recording window"
            );
        }
    }
}

#[test]
fn business_greeting_then_record_prompt_and_low_beep() {
    let mut pcm = vec![0u8; 75_000 * 48];
    for at in [49_385, 62_125] {
        for i in 0..3600 {
            let sample = ((i as f32 * 440. * std::f32::consts::TAU / 24000.).sin() * 16000.) as i16;
            let from = at * 48 + i * 2;
            pcm[from..from + 2].copy_from_slice(&sample.to_le_bytes());
        }
    }
    assert_one_cue(&pcm);
    replay(&pcm, 80, Window::Missed, &[]);
    pcm.resize(77_000 * 48, 0);
    pcm[60_000 * 48..].fill(0);
    let mut output = vec![0u8; pcm.len()];
    for frame in output[48_600 * 48..68_400 * 48].chunks_exact_mut(2) {
        frame.copy_from_slice(&1500_i16.to_le_bytes());
    }
    replay(&pcm, 80, Window::AlreadySpeaking, &output);
}

#[test]
#[ignore = "Read-only paired mailbox recording with speech over the tone and then review"]
fn private_speech_across_beep() {
    let pcm = read_track(std::env::var_os("SWITCHBOARD_REPLAY_WAV").unwrap());
    let output = read_track(std::env::var_os("SWITCHBOARD_REPLAY_OUTPUT").unwrap());
    for packet_ms in [20, 80, 100, 200] {
        replay(&pcm, packet_ms, Window::AlreadySpeaking, &output);
    }
}

fn read_track(path: std::ffi::OsString) -> Vec<u8> {
    let mut wav = hound::WavReader::open(path).unwrap();
    assert_eq!(
        (
            wav.spec().sample_rate,
            wav.spec().channels,
            wav.spec().bits_per_sample
        ),
        (24000, 1, 16)
    );
    assert!(wav.duration() >= 75 * 24000);
    wav.samples::<i16>()
        .flat_map(|s| s.unwrap().to_le_bytes())
        .collect()
}

#[test]
#[ignore = "Private local 24 kHz WAVs only; set SWITCHBOARD_REPLAY_WAV and optionally SWITCHBOARD_REPLAY_OUTPUT"]
fn private_offline_mailbox_replay() {
    let pcm = read_track(
        std::env::var_os("SWITCHBOARD_REPLAY_WAV").expect("Set the local remote track path"),
    );
    let output = std::env::var_os("SWITCHBOARD_REPLAY_OUTPUT")
        .map(read_track)
        .unwrap_or_default();
    eprintln!(
        "Local input {} ms, output {} ms",
        pcm.len() / 48,
        output.len() / 48
    );
    assert_one_cue(&pcm);
    replay(&pcm, 80, Window::Missed, &output);
}
