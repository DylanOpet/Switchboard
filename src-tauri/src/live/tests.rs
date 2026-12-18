use super::*;
mod mailbox_replay;
use crate::profile::{Field, Profile};
use crate::tests::{new_call, review};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
};

#[test]
fn setup_reads_only_model_access_and_never_creates_a_session() {
    use crate::setup::Status;
    let request = model_request(&client().unwrap(), "fixture")
        .build()
        .unwrap();
    assert_eq!(request.method(), reqwest::Method::GET);
    assert_eq!(
        request.url().as_str(),
        "https://api.openai.com/v1/models/gpt-live-1.1"
    );
    assert!(request.body().is_none());
    for (code, expected) in [
        (200, Status::Verified),
        (401, Status::Failed),
        (403, Status::Failed),
        (404, Status::Failed),
        (301, Status::Inconclusive),
        (429, Status::Inconclusive),
        (503, Status::Inconclusive),
    ] {
        assert_eq!(model_check(code).status, expected);
    }
}

fn secrets() -> Secrets {
    Secrets {
        api: String::from("test-only").into(),
        user: String::from("fixture-user").into(),
        pass: String::from("fixture-pass").into(),
        details: Default::default(),
    }
}
#[test]
fn public_opener_and_optional_verification_use_separate_channels() {
    let mut p = Profile::default();
    p.identity.owner = "Jordan Reed".into();
    p.identity.neutral = true;
    let example = review(true);
    let neutral = Review::with_profile(example.draft, example.config, &p).unwrap();
    assert_eq!(neutral.intro, "Hi, this is Avery, Jordan Reed’s assistant.");
    assert!(!neutral.greeting.contains("AI assistant"));
    assert!(neutral.rules.contains("identify yourself as AI"));
    p.identity.neutral = false;
    p.identity.pronunciation = "Reed rhymes with seed".into();
    p.details.birth_date = "1988-10-08".into();
    p.details.email = "sample@example.com".into();
    p.revision = id();
    let base = review(true);
    let mut d = base.draft;
    d.objective = "Privately discuss a follow-up".into();
    d.topic = "appointment availability.".into();
    d.record = true;
    let r = Review::with_profile(d.clone(), base.config.clone(), &p).unwrap();
    assert_eq!(
        r.intro,
        "Hi, I’m Avery, Jordan Reed’s AI assistant. I’m calling about appointment availability."
    );
    assert!(r.greeting.contains("voicemail") && r.greeting.contains("screening"));
    assert!(r.greeting.contains(RECORD) && r.greeting.contains("rhymes with seed"));
    d.omit_recording_notice = true;
    let quiet = Review::with_profile(d.clone(), base.config.clone(), &p).unwrap();
    assert!(quiet.draft.record && !quiet.greeting.contains(RECORD));
    assert!(!r.greeting.contains("Privately"));
    assert!(r.check_fields(&[Field::Email]).is_ok());
    assert!(r.check_fields(&[Field::Phone]).is_err());
    let mut creds = secrets();
    for s in [
        serde_json::to_string(&r).unwrap(),
        body(&r, &creds).unwrap().to_string(),
    ] {
        assert!(!s.contains("sample@example.com") && !s.contains("1988-10-08"));
    }
    creds.details = p.context(&r.profile.revision, &[Field::Email]).unwrap();
    let wire = body(&r, &creds).unwrap();
    assert!(wire["session"]["instructions"]
        .as_str()
        .unwrap()
        .contains("sample@example.com"));
    assert!(!wire.to_string().contains("1988-10-08"));
    assert!(!wire["session"]["input"]
        .to_string()
        .contains("sample@example.com"));
    assert!(!wire["transport"].to_string().contains("sample@example.com"));
    d.live = false;
    d.topic.clear();
    let sim = Review::with_profile(d, base.config, &p).unwrap();
    assert!(sim.profile.available.is_empty());
    assert!(sim.greeting.contains("operator's objective"));
    assert!(sim.rules.contains("resume the original objective"));
    assert!(!sim.greeting.contains("appointment"));
    assert!(sim.check_fields(&[Field::Email]).is_err());
}

#[test]
fn detail_requires_an_unchanged_connected_live_recipient() {
    fn profile() -> Profile {
        let mut p = Profile {
            revision: "current".into(),
            ..Default::default()
        };
        p.details.phone = "+14155550168".into();
        p
    }
    let mut c = new_call();
    c.view.detail_options.push(Field::Phone);
    c.profile_revision = "current".into();
    assert!(c.detail(Field::Phone, profile()).is_err());
    c.answer();
    assert!(c.detail(Field::Email, profile()).is_err());
    let cmd = c.detail(Field::Phone, profile()).unwrap();
    assert!(command(&cmd, "test").unwrap()["content"]
        .as_str()
        .unwrap()
        .contains("+14155550168"));
    assert!(!serde_json::to_string(&c.snapshot())
        .unwrap()
        .contains("+14155550168"));
    c.profile_revision = "changed".into();
    assert!(c.detail(Field::Phone, profile()).is_err());
    c.profile_revision = "current".into();
    c.view.row.live = false;
    assert!(c.detail(Field::Phone, profile()).is_err());
    c.view.row.live = true;
    c.view.row.transfer = true;
    assert!(c.detail(Field::Phone, profile()).is_err());
    c.view.row.transfer = false;
    c.end("done");
    assert!(c.detail(Field::Phone, profile()).is_err());
}
#[test]
fn creation_contract_is_live_sip() {
    let r = review(true);
    let v = body(&r, &secrets()).unwrap();
    assert_eq!(BASE, "https://api.openai.com/v1/live/sessions");
    assert_eq!(v["transport"]["type"], "sip");
    assert_eq!(v["transport"]["destination"], r.draft.destination);
    let trunk = &v["transport"]["trunk"];
    assert_eq!(trunk["provider_url"], "sips:sip.telnyx.com:5061");
    assert_eq!(trunk["auth"]["type"], "digest");
    assert_eq!(trunk["caller_number"], r.config.caller);
    assert_eq!(v["session"]["model"], "gpt-live-1.1");
    assert_eq!(v["session"]["store"], false);
    assert!(v["session"]["audio"].get("format").is_none());
    assert!(v["session"]["input"][0]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("AI assistant"));
    assert!(valid_session("live_123"));
    assert!(!valid_session("live_123/refer"));
}
#[test]
fn instructions_and_tones_use_live_commands() {
    let t = command(&Control::Tone('#'), "abc").unwrap();
    assert_eq!(
        t,
        json!({"type":"transport.dtmf.send","event":"#","event_id":"abc"})
    );
    let s = command(&Control::Instruction("Wait".into()), "abc").unwrap();
    assert_eq!(
        s,
        json!({"type":"session.instructions.append","content":"Wait","event_id":"abc","delegation_id":null})
    );
}
fn receive(c: &mut Call, v: Value) -> Outcome {
    event(c, &v, &mut HashMap::new(), &mut None)
}

#[test]
fn quiet_context_is_correlated_without_splitting_a_turn_or_becoming_an_instruction() {
    let mut c = new_call();
    c.answer();
    let mut pending = HashMap::new();
    let msg = send_control(
        &mut c,
        Control::Context("Prefer a morning.".into()),
        &mut pending,
    )
    .unwrap();
    assert_eq!(msg["type"], "session.thinking.append");
    assert_eq!(msg["content"], "Prefer a morning.");
    assert!(msg["delegation_id"].is_null());
    let key = msg["event_id"].as_str().unwrap();
    let ack = json!({"type":"session.thinking.appended","client_event_id":key,"event_id":"ack_1"});
    for wrong in [
        json!({"type":"session.instructions.appended","client_event_id":key}),
        json!({"type":"session.thinking.appended","client_event_id":"other_note"}),
        json!({"type":"session.thinking.appended","client_event_id":key,"session_id":"live_other"}),
    ] {
        event(&mut c, &wrong, &mut pending, &mut None);
    }
    assert!(c.view.lines.is_empty());
    assert_eq!(pending.len(), 1);
    c.line("Assistant", "May I", 0, 320, true);
    c.tick(7200);
    event(&mut c, &ack, &mut pending, &mut None);
    event(&mut c, &ack, &mut pending, &mut None);
    event(
        &mut c,
        &json!({"type":"session.thinking.appended","client_event_id":key}),
        &mut pending,
        &mut None,
    );
    assert!(pending.is_empty());
    assert_eq!(c.last_end, 320);
    c.line("Assistant", " check?", 320, 650, true);
    assert_eq!(c.view.lines.len(), 2);
    assert_eq!(c.view.row.assistant_turns, 1);
    assert_eq!(c.view.lines[0].text, "May I check?");
    assert_eq!(c.view.lines[1].role, "Context");
    let msg = send_control(
        &mut c,
        Control::Context("Another note".into()),
        &mut pending,
    )
    .unwrap();
    let err = json!({"type":"error","error":{"client_event_id":msg["event_id"],"message":"untrusted content"}});
    assert!(matches!(
        event(&mut c, &err, &mut pending, &mut None),
        Outcome::Continue
    ));
    assert!(pending.is_empty());
    assert_eq!(c.view.lines.len(), 2);
    assert_eq!(c.view.row.phase, Phase::Connected);
    assert!(!c.view.notice.contains("untrusted content"));
    assert!(!serde_json::to_string(&c.view.row)
        .unwrap()
        .contains("Prefer a morning"));
    c.line("Remote", "We have an opening.", 7300, 7500, true);
    c.view.row.phase = Phase::Ended;
    let speech = crate::recap::prepare(&mut c).unwrap();
    assert!(!serde_json::to_string(&speech)
        .unwrap()
        .contains("Prefer a morning"));
}

#[test]
fn screening_to_voicemail_sends_on_the_quiet_tail_before_any_more_speech() {
    use crate::pickup::Pickup;
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use tokio::sync::{mpsc, watch};
    let mut r = review(true);
    r.config.seconds = 1800;
    r.config.budget = 1.50;
    r.draft.voicemail.mode = crate::voicemail::Mode::Custom;
    r.draft.voicemail.message = format!(
        "Could you move my appointment to Friday? {}Thank you.",
        "A long reviewed message. ".repeat(18)
    );
    let r = Review::new(r.draft, r.config).unwrap();
    let wire = body(&r, &secrets()).unwrap();
    assert!(!wire.to_string().contains("move my appointment"));
    let (tx, mut rx) = mpsc::channel(4);
    let mut c = Call::new(&r, watch::channel(false).0, tx);
    let mut pending = HashMap::new();
    receive(&mut c, json!({"type":"transport.answered"}));
    for (ms, role, words) in [
        (0, "input", "Hi, if you record your name and reason for calling, I'll see if this person is available."),
        (6000, "output", "Hi, this is Avery. I'm calling about scheduling."),
        (19_000, "input", "Thanks, Jordan, please stay on the line."),
        (44_000, "input", "I'm sorry, this person is not available."),
        (45_100, "input", " If you would like to leave an add"),
        (46_100, "input", "itional message, please reply after the "),
        (47_100, "input", "tone."),
    ] {
        c.tick(ms);
        let delta = json!({"type": format!("session.{role}_transcript.delta"), "delta":words});
        assert!(matches!(receive(&mut c, delta), Outcome::Continue));
        assert!(rx.try_recv().is_err());
    }
    c.tick(48_000);
    assert_eq!(c.view.row.pickup, Pickup::WaitingTone);
    let beep = (0..6240)
        .flat_map(|i| {
            let v = 4200. * (i as f32 * std::f32::consts::TAU * 660. / 24000.).sin();
            (v as i16).to_le_bytes()
        })
        .collect::<Vec<_>>();
    let frame = |id: &str, raw: &[u8]| {
        json!({
            "type":"session.input_audio.append","event_id":id,"audio":STANDARD.encode(raw)
        })
    };
    assert!(matches!(
        receive(&mut c, frame("beep", &beep)),
        Outcome::Continue
    ));
    c.tick(48_100);
    assert!(rx.try_recv().is_err());
    let tail = frame("quiet", &[0; 3840]);
    let Outcome::Send(msg) = event(&mut c, &tail, &mut pending, &mut None) else {
        panic!("No immediate voicemail instruction after the beep");
    };
    assert_eq!(msg["type"], "session.instructions.append");
    let text = msg["content"].as_str().unwrap();
    assert!(text.ends_with(&format!("<say>{}</say>", r.voicemail_preview.unwrap())));
    assert_eq!(c.view.row.pickup, Pickup::SendingMessage);
    assert!(matches!(receive(&mut c, tail), Outcome::Continue));
    assert!(send_control(&mut c, Control::Voicemail, &mut pending).is_none());
    c.tick(48_500);
    assert!(rx.try_recv().is_err());
    assert_eq!(c.view.row.assistant_turns, 1);
    assert!(c.view.row.voicemail_line.is_none());
}

#[test]
fn reflected_mailbox_beep_requests_only_the_reviewed_script_once() {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use tokio::sync::{mpsc, watch};
    let mut r = review(true);
    r.config.allowlist.push("+14155550163".into());
    r.draft.voicemail.mode = crate::voicemail::Mode::Custom;
    r.draft.voicemail.message = "A private draft made public at review".into();
    r.draft.voicemail.callback = "+14155550163".into();
    let r = Review::new(r.draft, r.config).unwrap();
    let wire = body(&r, &secrets()).unwrap().to_string();
    assert!(!wire.contains("private draft") && !wire.contains("0163"));
    let (tx, mut rx) = mpsc::channel(4);
    let mut c = Call::new(&r, watch::channel(false).0, tx);
    let mut pending = HashMap::new();
    receive(&mut c, json!({"type":"transport.answered"}));
    receive(
        &mut c,
        json!({"type":"session.input_transcript.delta","delta":"Hello, please leave a message after the tone."}),
    );
    assert!(!c.view.capturing);
    c.tick(1300);
    assert!(send_control(&mut c, Control::Context("wait".into()), &mut pending).is_none());
    assert!(send_control(
        &mut c,
        Control::Instruction("Read it now".into()),
        &mut pending
    )
    .is_none());
    assert!(rx.try_recv().is_err());
    let tone = (0..7200)
        .map(|i| ((i as f32 * std::f32::consts::TAU / 24.).sin() * 8400.) as i16)
        .chain(std::iter::repeat_n(0, 2400))
        .flat_map(i16::to_le_bytes)
        .collect::<Vec<_>>();
    let frame = json!({"type":"session.input_audio.append","event_id":"beep","audio":STANDARD.encode(tone)});
    receive(&mut c, frame.clone());
    c.tick(1650);
    let message = send_control(&mut c, rx.try_recv().unwrap(), &mut pending).unwrap();
    assert_eq!(message["type"], "session.instructions.append");
    assert!(message["content"]
        .as_str()
        .unwrap()
        .contains(r.voicemail_preview.as_deref().unwrap()));
    assert!(message["content"]
        .as_str()
        .unwrap()
        .contains("+1 (415) 555-0163"));
    assert!(send_control(&mut c, Control::Voicemail, &mut pending).is_none());
    receive(&mut c, frame);
    c.tick(3500);
    assert!(rx.try_recv().is_err());
    event(
        &mut c,
        &json!({"type":"session.instructions.appended","client_event_id":message["event_id"]}),
        &mut pending,
        &mut None,
    );
    assert_eq!(c.view.row.assistant_turns, 0);
    assert_eq!(c.view.row.pickup, crate::pickup::Pickup::SendingMessage);
    receive(
        &mut c,
        json!({"type":"session.output_audio.delta","delta":"/38="}),
    );
    c.tick(7100);
    assert_eq!(c.view.row.phase, Phase::Ending);
    assert!(c.view.row.reason.contains("Delivery unconfirmed"));
    c.view.row.phase = Phase::Ended;
    assert!(crate::recap::prepare(&mut c).is_none());
    assert!(!serde_json::to_string(&c.snapshot())
        .unwrap()
        .contains("0163"));
}
#[test]
fn replay_does_not_duplicate_or_regress() {
    let mut c = new_call();
    receive(
        &mut c,
        json!({"type":"transport.answered","session_id":"other"}),
    );
    assert_eq!(c.view.row.phase, Phase::Dialing);
    receive(&mut c, json!({"type":"transport.ringing","event_id":"a"}));
    assert_eq!(c.view.row.phase, Phase::Ringing);
    receive(&mut c, json!({"type":"transport.answered","event_id":"b"}));
    receive(&mut c, json!({"type":"transport.ringing","event_id":"c"}));
    assert_eq!(c.view.row.phase, Phase::Connected);
    for key in ["f", "f", "g"] {
        receive(
            &mut c,
            json!({"type":"session.input_transcript.delta","event_id":key,"delta":if key=="f"{"Hi"}else{" there."},"start_ms":50,"end_ms":200}),
        );
    }
    assert_eq!(c.view.lines[0].text, "Hi there.");
    assert_eq!(c.view.row.remote_turns, 1);
    receive(
        &mut c,
        json!({"type":"session.output_transcript.delta","delta":"Hello"}),
    );
    assert_eq!(c.view.lines[1].role, "Assistant");
}
#[test]
fn reflected_audio_is_measured_on_separate_channels() {
    let mut c = new_call();
    receive(
        &mut c,
        json!({"type":"session.output_audio.delta","delta":"/38=","end_ms":100}),
    );
    assert_eq!(c.view.levels[0], [100, 0]);
    c.tick(200);
    receive(
        &mut c,
        json!({"type":"session.output_audio.delta","delta":"/38=","end_ms":100}),
    );
    receive(
        &mut c,
        json!({"type":"session.input_audio.append","audio":"/38="}),
    );
    assert_eq!(c.view.levels[1], [0, 100]);
    receive(
        &mut c,
        json!({"type":"session.input_audio.append","audio":"bad data!"}),
    );
    assert_eq!(c.view.lines.len(), 0)
}
#[test]
fn usage_is_cumulative_and_only_closed_is_final() {
    let mut c = new_call();
    for seconds in [1, 12, 12, 15] {
        receive(
            &mut c,
            json!({"type":"session.usage.updated","usage":{"seconds":seconds}}),
        );
    }
    assert_eq!(c.view.row.usage, Some(15.));
    assert!(!c.view.row.finalized);
    let out = receive(
        &mut c,
        json!({"type":"session.closed","usage":{"seconds":18.2},"reason":"remote_hangup"}),
    );
    assert!(matches!(out, Outcome::Done(Finish(Phase::Ended, _))));
    assert!(c.view.row.finalized);
    assert_eq!(c.view.row.usage, Some(18.2));
    assert_eq!(no_final(false).0, Phase::Uncertain);
    assert_eq!(no_final(true).0, Phase::Failed)
}
#[test]
fn provider_errors_do_not_leak_remote_messages() {
    let mut c = new_call();
    receive(
        &mut c,
        json!({"type":"transport.failed","error":{"message":"fixture-pass"}}),
    );
    assert_eq!(c.view.row.phase, Phase::Ending);
    assert!(!serde_json::to_string(&c.view)
        .unwrap()
        .contains("fixture-pass"))
}

// A real loopback TCP peer. No OpenAI request, trunk credentials or external dialing.
async fn peer(status: &str, data: &str) -> std::result::Result<String, Finish> {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/v1/live/sessions", listener.local_addr().unwrap());
    let reply=format!("HTTP/1.1 {status}\r\nContent-Length: {}\r\nLocation: {url}\r\nConnection: close\r\n\r\n{data}",data.len());
    let task = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut buf = vec![0; 16384];
        let n = socket.read(&mut buf).await.unwrap();
        assert!(buf[..n].starts_with(b"POST /v1/live/sessions HTTP/1.1"));
        if !reply.starts_with("HTTP/1.1 drop") {
            socket.write_all(reply.as_bytes()).await.unwrap();
        }
        drop(socket);
        assert!(
            timeout(Duration::from_millis(400), listener.accept())
                .await
                .is_err(),
            "unsafe second POST"
        );
    });
    let result = create(&client().unwrap(), &url, &review(true), &secrets()).await;
    task.await.unwrap();
    result
}
#[tokio::test]
async fn single_create_no_retry_on_ambiguous_transport() {
    for status in [
        "drop",
        "307 Temporary Redirect",
        "502 Bad Gateway",
        "504 Gateway Timeout",
        "201 Created",
    ] {
        assert!(matches!(
            peer(status, "{}").await,
            Err(Finish(Phase::Uncertain, _))
        ))
    }
}
#[tokio::test]
async fn auth_failures_are_actionable_and_redacted() {
    assert!(
        matches!(peer("401 Unauthorized","fixture-pass").await,Err(Finish(Phase::Failed,s)) if s.contains("401")&&!s.contains("fixture-pass"))
    )
}
#[tokio::test]
async fn created_session_preserves_id() {
    let result = peer(
        "201 Created",
        r#"{"session":{"id":"live_123"},"transport":{"type":"sip"}}"#,
    )
    .await;
    assert_eq!(result.ok().as_deref(), Some("live_123"));
}

async fn accept_http(listener: &TcpListener, path: &str, reply: &str) -> String {
    accept_status(
        listener,
        path,
        if reply.is_empty() {
            "200 OK"
        } else {
            "201 Created"
        },
        reply,
    )
    .await
}
async fn accept_status(listener: &TcpListener, path: &str, status: &str, reply: &str) -> String {
    let (mut socket, _) = listener.accept().await.unwrap();
    let mut bytes = Vec::new();
    loop {
        let mut buf = [0; 2048];
        let n = socket.read(&mut buf).await.unwrap();
        assert_ne!(n, 0);
        bytes.extend_from_slice(&buf[..n]);
        let msg = String::from_utf8_lossy(&bytes);
        if let Some((headers, body)) = msg.split_once("\r\n\r\n") {
            let length = headers
                .lines()
                .find_map(|l| {
                    l.to_lowercase()
                        .strip_prefix("content-length: ")
                        .and_then(|s| s.parse::<usize>().ok())
                })
                .unwrap_or_default();
            if body.len() < length {
                continue;
            }
            assert!(headers.starts_with(&format!("POST {path} HTTP/1.1")));
            assert!(headers
                .to_ascii_lowercase()
                .contains("authorization: bearer test-only"));
            let response = format!(
                "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{reply}",
                reply.len()
            );
            socket.write_all(response.as_bytes()).await.unwrap();
            return body.into();
        }
    }
}

async fn auto_handoff_loopback(status: &str, expected: Stage, instruction: &str) {
    use std::sync::{Arc, Mutex};
    use tokio::sync::{mpsc, watch};
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}/v1/live/sessions", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel(5);
    let (stop, stopped) = watch::channel(false);
    let mut g = crate::tests::engine();
    let mut saved = Profile::default();
    saved.identity.owner = "Jordan Reed".into();
    saved.details.phone = "+14155550177".into();
    let mut seed = review(true);
    seed.config.allowlist.push(saved.details.phone.clone());
    let mut r = Review::with_profile(seed.draft, seed.config, &saved).unwrap();
    r.handoff.verify(true, &saved, &r.config).unwrap();
    let offer = r.handoff.offer.clone();
    let call = Call::new(&r, stop, tx);
    g.db.put(&call.view.row).unwrap();
    g.current = Some(call);
    let state = Arc::new(Mutex::new(g));
    let mut worker = Worker {
        review: r,
        rx,
        stopped,
        secrets: None,
    };
    let peer = state.clone();
    let fake = async move {
        let req = accept_http(
            &listener,
            "/v1/live/sessions",
            r#"{"session":{"id":"live_auto"}}"#,
        )
        .await;
        assert!(!req.contains(&saved.details.phone));
        let body: Value = serde_json::from_str(&req).unwrap();
        assert_eq!(
            body["session"]["delegation"]["acknowledgement_delay_ms"],
            800
        );
        assert!(body["session"]["instructions"]
            .as_str()
            .unwrap()
            .contains(&offer));
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut ws = tokio_tungstenite::accept_async(&mut socket).await.unwrap();
        let del = json!({"type":"session.delegation.created","event_id":"delegation_1","offset_ms":1200,
            "delegation":{"id":"del_1","type":"delegation","target":"client"}});
        for msg in [
            json!({"type":"transport.answered"}),
            json!({"type":"session.input_transcript.delta","delta":"We need him on the line.","start_ms":50,"end_ms":150}),
            json!({"type":"session.output_transcript.delta","delta":offer,"start_ms":200,"end_ms":700}),
            json!({"type":"session.input_transcript.delta","delta":"Yes please!","start_ms":900,"end_ms":1100}),
            del.clone(),
            del,
        ] {
            ws.send(Message::Text(msg.to_string().into()))
                .await
                .unwrap();
        }
        let frame = ws.next().await.unwrap().unwrap();
        let msg: Value = serde_json::from_str(frame.to_text().unwrap()).unwrap();
        assert_eq!(msg["type"], "session.thinking.append");
        assert_eq!(msg["delegation_id"], "del_1");
        assert_eq!(msg["content"], "");
        assert!(timeout(Duration::from_millis(120), listener.accept())
            .await
            .is_err());
        lock(&peer).call().tick(2400);
        let refer = accept_status(&listener, "/v1/live/sessions/live_auto/refer", status, "").await;
        assert_eq!(
            serde_json::from_str::<Value>(&refer).unwrap(),
            json!({"target_uri":"tel:+14155550177"})
        );
        let frame = ws.next().await.unwrap().unwrap();
        let msg: Value = serde_json::from_str(frame.to_text().unwrap()).unwrap();
        assert_eq!(msg["delegation_id"], "del_1");
        if expected == Stage::Rejected {
            assert_eq!(msg["type"], "session.commentary.append");
            assert_eq!(msg["content"],"Sorry, I couldn’t get the call through. Would you mind calling Jordan at the number you have on file?");
        } else {
            assert_eq!(msg["type"], "session.instructions.append");
            assert_eq!(msg["content"], instruction);
        }
        assert!(!msg.to_string().contains(&saved.details.phone));
        {
            let mut g = lock(&peer);
            let c = g.call();
            assert_eq!(c.view.handoff.stage, expected);
            assert_eq!(c.view.row.phase, Phase::Connected);
            assert!(c.queue_transfer(None).is_err());
            assert!(!serde_json::to_string(&c.snapshot())
                .unwrap()
                .contains(&saved.details.phone));
            c.request_callback().unwrap();
        }
        let frame = ws.next().await.unwrap().unwrap();
        let msg: Value = serde_json::from_str(frame.to_text().unwrap()).unwrap();
        assert_eq!(msg["content"], handoff::CALLBACK);
        assert!(msg["delegation_id"].is_null());
        assert!(timeout(Duration::from_millis(120), listener.accept())
            .await
            .is_err());
        ws.send(Message::Text(
            json!({"type":"session.closed","reason":"remote_hangup","usage":{"seconds":9}})
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
        while let Some(Ok(frame)) = ws.next().await {
            if frame.is_close() {
                break;
            }
        }
    };
    let (finish, _) = tokio::join!(run_with_base(&state, &mut worker, secrets(), &base), fake);
    assert_eq!(finish.0, Phase::Ended);
    assert_eq!(lock(&state).call().view.row.usage, Some(9.));
}

#[tokio::test]
async fn full_handoff_protocol_accepted_refused_and_uncertain() {
    for (status, stage, instruction) in [
        ("200 OK", Stage::Submitted, handoff::WAITING),
        ("403 Forbidden", Stage::Rejected, handoff::REJECTED),
        ("503 Service Unavailable", Stage::Unknown, handoff::UNKNOWN),
    ] {
        timeout(
            Duration::from_secs(6),
            auto_handoff_loopback(status, stage, instruction),
        )
        .await
        .unwrap();
    }
}

async fn loopback(disconnect: bool) {
    use std::sync::{Arc, Mutex};
    use tokio::sync::{mpsc, watch};
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}/v1/live/sessions", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel(5);
    let (stop, stopped) = watch::channel(false);
    let mut g = crate::tests::engine();
    let mut r = review(true);
    r.config.allowlist.push("+14155550163".into());
    r.profile.available.push(Field::Email);
    let call = Call::new(&r, stop, tx.clone());
    g.db.put(&call.view.row).unwrap();
    g.current = Some(call);
    let state = Arc::new(Mutex::new(g));
    let mut worker = Worker {
        review: r,
        rx,
        stopped,
        secrets: None,
    };
    let peer = state.clone();
    let fake = async move {
        let req = accept_http(
            &listener,
            "/v1/live/sessions",
            r#"{"session":{"id":"live_loop"}}"#,
        )
        .await;
        assert_eq!(
            serde_json::from_str::<Value>(&req).unwrap()["session"]["model"],
            MODEL
        );
        assert!(!req.contains("office@example.com"));
        let (mut sock, _) = listener.accept().await.unwrap();
        let mut prefix = [0; 512];
        let n = sock.peek(&mut prefix).await.unwrap();
        assert!(String::from_utf8_lossy(&prefix[..n])
            .starts_with("GET /v1/live/sessions/live_loop/attach "));
        let mut ws = tokio_tungstenite::accept_async(&mut sock).await.unwrap();
        if disconnect {
            ws.close(None).await.unwrap();
            accept_http(&listener, "/v1/live/sessions/live_loop/hangup", "").await;
            return;
        }
        for kind in ["transport.ringing", "transport.answered"] {
            ws.send(Message::Text(
                json!({"type":kind,"event_id":kind,"session_id":"live_loop"})
                    .to_string()
                    .into(),
            ))
            .await
            .unwrap();
        }
        while lock(&peer).call().view.row.phase != Phase::Connected {
            tokio::task::yield_now().await
        }
        tx.send(Control::Tone('3')).await.unwrap();
        tx.send(Control::Instruction("Test".into())).await.unwrap();
        let mut profile = Profile::default();
        profile.details.email = "office@example.com".into();
        let detail = lock(&peer).call().detail(Field::Email, profile).unwrap();
        tx.send(detail).await.unwrap();
        tx.send(Control::Context("Prefer Thursday.".into()))
            .await
            .unwrap();
        for (index, expected) in [
            "transport.dtmf.send",
            "session.instructions.append",
            "session.instructions.append",
            "session.thinking.append",
        ]
        .into_iter()
        .enumerate()
        {
            loop {
                let frame = ws.next().await.unwrap().unwrap();
                if let Message::Text(text) = frame {
                    let value: Value = serde_json::from_str(&text).unwrap();
                    assert_eq!(value["type"], expected);
                    assert_eq!(text.contains("office@example.com"), index == 2);
                    assert_eq!(text.contains("Prefer Thursday."), index == 3);
                    let kind = if expected.starts_with("transport") {
                        "transport.dtmf.sent"
                    } else if index == 3 {
                        assert_eq!(value["delegation_id"], Value::Null);
                        "session.thinking.appended"
                    } else {
                        "session.instructions.appended"
                    };
                    ws.send(Message::Text(
                        json!({"type":kind,"client_event_id":value["event_id"]})
                            .to_string()
                            .into(),
                    ))
                    .await
                    .unwrap();
                    break;
                }
            }
        }
        lock(&peer)
            .call()
            .queue_transfer(Some("+14155550163"))
            .unwrap();
        let refer = accept_http(&listener, "/v1/live/sessions/live_loop/refer", "").await;
        assert_eq!(
            serde_json::from_str::<Value>(&refer).unwrap()["target_uri"],
            "tel:+14155550163"
        );
        while !lock(&peer).call().view.row.transfer {
            tokio::task::yield_now().await
        }
        lock(&peer).call().end("Operator");
        let end = accept_http(&listener, "/v1/live/sessions/live_loop/hangup", "").await;
        assert!(end.is_empty());
        ws.send(Message::Text(
            json!({"type":"session.closed","reason":"close_requested","usage":{"seconds":30}})
                .to_string()
                .into(),
        ))
        .await
        .unwrap();
        // Drain control frames until the client disconnects. Abrupt TCP close with
        // an unread ping can discard the last message on Windows (RST).
        while let Some(Ok(frame)) = ws.next().await {
            if frame.is_close() {
                break;
            }
        }
    };
    let (finish, _) = tokio::join!(run_with_base(&state, &mut worker, secrets(), &base), fake);
    let mut g = lock(&state);
    let view = &g.call().view;
    if disconnect {
        assert_eq!(finish.0, Phase::Failed);
        assert!(!view.row.finalized);
    } else {
        assert_eq!(finish.0, Phase::Ended, "{}", finish.1);
        assert_eq!(view.row.usage, Some(30.));
        assert!(view.row.finalized);
        assert_eq!(view.lines.len(), 3);
        assert_eq!(view.lines[0].role, "Operator");
        assert!(view.lines[1].text.contains("Approved email address"));
        assert_eq!(view.lines[2].role, "Context");
        assert_eq!(view.lines[2].text, "Prefer Thursday.");
        assert!(!serde_json::to_string(&view)
            .unwrap()
            .contains("office@example.com"));
        assert!(!serde_json::to_string(&g.db.history().unwrap())
            .unwrap()
            .contains("office@example.com"));
    }
}
#[tokio::test]
async fn http_and_sideband_through_final_usage() {
    timeout(Duration::from_secs(6), loopback(false))
        .await
        .unwrap()
}
#[tokio::test]
async fn lost_socket_triggers_hangup_without_redial() {
    timeout(Duration::from_secs(6), loopback(true))
        .await
        .unwrap()
}

#[test]
fn stop_recording_prevents_more_pcm_writes() {
    let dir = std::env::temp_dir().join(format!("switchboard-recording-{}", id()));
    let mut c = new_call();
    c.view.capturing = true;
    let mut cap = Some(Capture::open(&dir, "test").unwrap());
    let frame = json!({"type":"session.input_audio.append","audio":"/38="});
    event(&mut c, &frame, &mut HashMap::new(), &mut cap);
    c.view.capturing = false;
    event(&mut c, &frame, &mut HashMap::new(), &mut cap);
    assert!(cap.is_none());
    assert_eq!(
        hound::WavReader::open(dir.join("test-remote.wav"))
            .unwrap()
            .len(),
        1
    );
    for role in ["assistant", "remote"] {
        std::fs::remove_file(dir.join(format!("test-{role}.wav"))).unwrap()
    }
    std::fs::remove_dir(dir).unwrap();
}
