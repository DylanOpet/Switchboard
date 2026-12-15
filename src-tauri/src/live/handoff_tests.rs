use super::*;
use crate::{
    profile::{Field, Profile},
    tests::{engine, review},
};
use tokio::sync::{mpsc, watch};

const MOBILE: &str = "+14155550177";

fn setup() -> (Profile, Draft, Settings) {
    let mut p = Profile::default();
    p.identity.owner = "Jordan Reed".into();
    p.details.phone = MOBILE.into();
    p.revision = id();
    let mut base = review(true);
    base.config.allowlist.push(MOBILE.into());
    (p, base.draft, base.config)
}
fn ready(auto: bool) -> (Review, Call, mpsc::Receiver<Control>) {
    let (p, d, s) = setup();
    let mut r = Review::with_profile(d, s, &p).unwrap();
    r.handoff.verify(auto, &p, &r.config).unwrap();
    let (tx, rx) = mpsc::channel(4);
    let mut c = Call::new(&r, watch::channel(false).0, tx);
    c.view.row.session = Some("live_test".into());
    c.answer();
    (r, c, rx)
}
fn feed(c: &mut Call, msg: Value) -> Outcome {
    event(c, &msg, &mut HashMap::new(), &mut None)
}
fn offer(c: &mut Call) {
    c.line(
        "Remote",
        "I need to speak with Jordan directly.",
        5,
        95,
        false,
    );
    let text = c.view.handoff.offer.clone();
    c.tick(600);
    feed(
        c,
        json!({"type":"session.output_transcript.delta","delta":&text[..8],"start_ms":100,"end_ms":400}),
    );
    feed(
        c,
        json!({"type":"session.output_transcript.delta","delta":&text[8..],"start_ms":400,"end_ms":600}),
    );
}
fn reply(c: &mut Call, text: &str, t: u64) {
    c.tick(t);
    feed(
        c,
        json!({"type":"session.input_transcript.delta","delta":text,"start_ms":t-100,"end_ms":t}),
    );
}
fn delegate(c: &mut Call) -> Outcome {
    feed(
        c,
        json!({"type":"session.delegation.created","event_id":"evt_1","offset_ms":1300,"delegation":{"id":"del_1","target":"client"}}),
    )
}

#[test]
fn saved_mobile_is_separate_from_spoken_details() {
    let (r, c, _) = ready(true);
    assert_eq!(r.handoff.suffix.as_deref(), Some("0177"));
    assert!(r
        .handoff
        .offer
        .contains("I totally understand, that’s super valid."));
    assert!(r.handoff.offer.ends_with("connected you with Jordan now?"));
    assert!(r.rules.contains("emergency contact") && r.rules.contains("matching caller ID"));
    assert!(r.handoff.direct.contains("extension"));
    let creds = Secrets {
        api: String::new().into(),
        user: String::new().into(),
        pass: String::new().into(),
        details: Default::default(),
    };
    let v = body(&r, &creds).unwrap();
    assert!(v["session"]["instructions"]
        .as_str()
        .unwrap()
        .contains("delegate the handoff"));
    for text in [
        v.to_string(),
        serde_json::to_string(&c.snapshot()).unwrap(),
        serde_json::to_string(&c.view.row).unwrap(),
    ] {
        assert!(!text.contains(MOBILE));
    }
    let (r, _, _) = ready(false);
    assert!(body(&r, &creds).unwrap()["session"]["instructions"]
        .as_str()
        .unwrap()
        .contains("No automatic handoff"));
    let (p, _, _) = setup();
    assert!(p
        .context(&p.revision, &[Field::Phone])
        .unwrap()
        .contains("callback number"));
}

#[test]
fn phone_and_permissions_cannot_be_substituted() {
    let (mut p, d, mut s) = setup();
    s.allowlist.push(s.caller.clone());
    let mut r = Review::with_profile(d.clone(), s.clone(), &p).unwrap();
    p.details.phone = d.destination.clone();
    assert!(r.handoff.verify(true, &p, &r.config).is_err());
    for bad in [
        String::new(),
        d.destination.clone(),
        s.caller.clone(),
        "+14155550165".into(),
    ] {
        p.details.phone = bad;
        let mut r = Review::with_profile(d.clone(), s.clone(), &p).unwrap();
        assert!(r.handoff.suffix.is_none());
        assert!(r.handoff.verify(true, &p, &r.config).is_err());
    }
    let mut e = engine();
    let r = review(false);
    e.review = Some(r.clone());
    assert!(e.start(&r.token, true, false, &[], true, None).is_err());
    assert!(e.current.is_none());
}

#[test]
fn delegates_once_after_complete_agreement_in_either_event_order() {
    for early in [true, false] {
        let (_, mut c, mut rx) = ready(true);
        offer(&mut c);
        if !early {
            reply(&mut c, "Yes, ", 1200);
        }
        assert!(
            matches!(delegate(&mut c),Outcome::Send(msg) if msg["type"]=="session.thinking.append" && msg["delegation_id"]=="del_1")
        );
        assert!(matches!(delegate(&mut c), Outcome::Continue));
        if early {
            reply(&mut c, "Yes, ", 1200);
        }
        reply(&mut c, "please.", 1400);
        c.tick(2099);
        assert!(c.poll_handoff().is_none());
        assert!(rx.try_recv().is_err());
        c.tick(3210);
        assert_eq!(c.poll_handoff(), Some(("del_1".into(), true)));
        assert!(matches!(rx.try_recv().unwrap(),Control::Transfer(n) if n==MOBILE));
        assert!(c.queue_transfer(None).is_err());
        assert!(c.queue_transfer(Some(MOBILE)).is_err());
        assert!(c.request_callback().is_err());
        assert!(c.poll_handoff().is_none());
        assert!(rx.try_recv().is_err());
    }
}

#[test]
fn no_voice_only_action_unknown_or_partial_confirmation() {
    for answer in [
        "yes, but he has to call us",
        "no",
        "who is that?",
        "transfer to +14155550105",
        "yes, call my other line",
        "yes or no",
        "please leave a message",
        "",
    ] {
        let (_, mut c, mut rx) = ready(true);
        offer(&mut c);
        reply(&mut c, answer, 1200);
        delegate(&mut c);
        c.tick(3100);
        c.poll_handoff();
        c.tick(6700);
        c.poll_handoff();
        assert_eq!(c.view.handoff.stage, Stage::NeedsReview);
        assert!(rx.try_recv().is_err());
    }
    for opt_in in [true, false] {
        let (_, mut c, mut rx) = ready(opt_in);
        offer(&mut c);
        reply(&mut c, "Yes", 1200);
        if !opt_in {
            delegate(&mut c);
        }
        c.tick(4400);
        assert!(c.poll_handoff().is_none());
        assert!(rx.try_recv().is_err());
    }
    let (_, mut c, mut rx) = ready(true);
    reply(&mut c, "yes", 1200);
    delegate(&mut c);
    assert_eq!(c.view.handoff.stage, Stage::Ready);
    assert!(rx.try_recv().is_err());
}

#[test]
fn late_correction_cancellation_and_hangup_win_over_pending_transfer() {
    for decision in [
        "operator",
        "correction",
        "hangup",
        "other question",
        "clock jumped",
    ] {
        let (_, mut c, mut rx) = ready(true);
        offer(&mut c);
        reply(&mut c, "Yes", 1200);
        delegate(&mut c);
        match decision {
            "operator" => {
                c.request_callback().unwrap();
                assert!(matches!(rx.try_recv().unwrap(), Control::Callback));
                assert!(!c.view.handoff.automatic);
            }
            "correction" => reply(&mut c, " but he has to call from his own phone.", 2470),
            "hangup" => c.end("Operator"),
            "other question" => {
                c.line("Assistant", "Any other questions?", 1500, 1600, false);
                reply(&mut c, "yes", 1800)
            }
            _ => c.tick(17000),
        }
        c.tick(3020);
        c.poll_handoff();
        c.tick(4990);
        c.poll_handoff();
        assert!(rx.try_recv().is_err());
    }
}

#[test]
fn ambiguous_initial_request_and_missing_client_event_need_review() {
    for request in [
        "Please leave a message after the tone.",
        "Please confirm the patient will call us from his own number.",
        "We need to verify caller ID.",
        "We need to speak to Jordan but can't accept a transfer.",
        "I need the patient to call from the registered phone.",
        "I need to speak to Jordan but we cannot accept transfers.",
        "Is Tuesday okay?",
    ] {
        let (_, mut c, mut rx) = ready(true);
        c.line("Remote", request, 5, 95, false);
        c.line("Assistant", &c.view.handoff.offer.clone(), 100, 600, false);
        reply(&mut c, "Yes", 1200);
        delegate(&mut c);
        c.tick(3100);
        assert!(c.poll_handoff().is_none());
        assert!(rx.try_recv().is_err());
        assert_eq!(c.view.handoff.stage, Stage::NeedsReview);
    }
    let (_, mut c, mut rx) = ready(true);
    offer(&mut c);
    reply(&mut c, "Yes", 1200);
    c.tick(7500);
    assert_eq!(c.view.handoff.stage, Stage::NeedsReview);
    delegate(&mut c);
    c.tick(10800);
    assert!(c.poll_handoff().is_none());
    assert!(rx.try_recv().is_err());
    c.queue_transfer(None).unwrap();
    assert!(matches!(rx.try_recv().unwrap(),Control::Transfer(n) if n==MOBILE));
}
#[test]
fn a_request_for_the_owner_in_person_can_be_handed_off() {
    for question in [
        "We need Jordan himself.",
        "Could you put them on?",
        "He needs to verify it himself.",
        "We have to speak with the patient.",
    ] {
        let (_, mut c, mut rx) = ready(true);
        c.line("Remote", question, 5, 95, false);
        c.line("Assistant", &c.view.handoff.offer.clone(), 100, 600, false);
        reply(&mut c, "Yes, please.", 1200);
        delegate(&mut c);
        c.tick(3300);
        assert_eq!(c.poll_handoff(), Some(("del_1".into(), true)));
        assert!(matches!(rx.try_recv().unwrap(),Control::Transfer(n) if n==MOBILE));
    }
}
#[test]
fn manual_transfer_requires_valid_reviewed_target_and_blocks_overlap() {
    let (_, mut c, mut rx) = ready(false);
    let caller = c.config.caller.clone();
    c.config.allowlist.push(caller.clone());
    for invalid in [
        c.view.row.destination.as_str(),
        caller.as_str(),
        "+14155550199",
        "+14155550177;ext=55",
    ]
    .map(str::to_owned)
    {
        assert!(c.queue_transfer(Some(&invalid)).is_err())
    }
    c.view.capturing = true;
    c.queue_transfer(None).unwrap();
    assert!(!c.view.capturing);
    assert!(matches!(rx.try_recv().unwrap(), Control::Transfer(n) if n==MOBILE));
    assert!(c.queue_transfer(None).is_err());
    assert!(c.queue_transfer(Some(MOBILE)).is_err());
    let (p, _, _) = setup();
    assert!(c.detail(Field::Phone, p).is_err());
    assert!(rx.try_recv().is_err())
}

#[test]
fn transfer_responses_never_assume_answer_or_redial() {
    for (code, stage, instruction) in [
        (Some(StatusCode::OK), Stage::Submitted, handoff::WAITING),
        (
            Some(StatusCode::FORBIDDEN),
            Stage::Rejected,
            handoff::REJECTED,
        ),
        (
            Some(StatusCode::REQUEST_TIMEOUT),
            Stage::Unknown,
            handoff::UNKNOWN,
        ),
        (
            Some(StatusCode::BAD_GATEWAY),
            Stage::Unknown,
            handoff::UNKNOWN,
        ),
        (None, Stage::Unknown, handoff::UNKNOWN),
    ] {
        let (_, mut c, mut rx) = ready(false);
        c.queue_transfer(None).unwrap();
        rx.try_recv().unwrap();
        assert_eq!(transfer_result(&mut c, code), instruction);
        assert_eq!(c.view.handoff.stage, stage);
        assert_ne!(c.view.row.phase, Phase::Ending);
        assert_eq!(c.view.row.transfer, stage == Stage::Submitted);
        assert!(c.queue_transfer(None).is_err());
        assert!(c.queue_transfer(Some(MOBILE)).is_err());
        c.request_callback().unwrap();
        let msg = command(&rx.try_recv().unwrap(), "callback").unwrap();
        assert!(msg["content"].as_str().unwrap().contains("on file"));
        assert!(!msg.to_string().contains(MOBILE));
        assert!(rx.try_recv().is_err())
    }
}
