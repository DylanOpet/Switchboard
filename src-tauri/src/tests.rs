use crate::{domain::*, engine::Engine, storage::Db, vault};
use rusqlite::Connection;
use tokio::sync::{mpsc, watch};
pub(crate) fn review(live: bool) -> Review {
    Review::new(
        Draft {
            live,
            destination: "+14155550142".into(),
            voice: "marin".into(),
            objective: DEMO.into(),
            topic: String::new(),
            voicemail: Default::default(),
            record: false,
            omit_recording_notice: false,
        },
        Settings {
            verified: true,
            caller: "+14155550100".into(),
            allowlist: vec!["+14155550142".into()],
            ..Default::default()
        },
    )
    .unwrap()
}
pub(crate) fn new_call() -> Call {
    let mut c = Call::new(&review(true), watch::channel(false).0, mpsc::channel(1).0);
    c.view.row.session = Some("live_test".into());
    c
}
pub(crate) fn engine() -> Engine {
    Engine {
        db: Db::open(Connection::open_in_memory().unwrap()).unwrap(),
        dir: Default::default(),
        review: None,
        current: None,
        credential_revisions: [0; 2],
    }
}
#[test]
fn e164_only() {
    assert_eq!(number("+1 (415) 555-0142").unwrap(), "+14155550142");
    for invalid in [
        "+0",
        "911",
        "tel:+123",
        "+1#",
        "+1234567890123456",
        "+１2",
        "+12\r\n",
        "+1@evil",
    ] {
        assert!(number(invalid).is_err())
    }
}
#[test]
fn no_unlisted_numbers_or_unverified_caller() {
    let r = review(true);
    let mut c = r.config;
    assert!(c.allow("+14155550143").is_err());
    c.allowlist.push(c.caller.clone());
    assert!(c.allow(&c.caller).is_err());
    c.verified = false;
    assert!(c.allow(&r.draft.destination).is_err());
    c.verified = true;
    c.allowlist.clear();
    assert!(Review::new(r.draft, c).is_err())
}

#[test]
fn named_allowlist_is_backward_compatible_and_never_grants_access() {
    let old = r#"{"host":"sip.telnyx.com","caller":"+14155550100","verified":true,"allowlist":["+14155550142"],"seconds":300,"budget":1,"carrierRate":0}"#;
    let mut config: Settings = serde_json::from_str(old).unwrap();
    assert!(config.allowlist_names.is_empty());
    config
        .allowlist_names
        .insert("+1 (415) 555-0142".into(), "  Clinic  ".into());
    config
        .allowlist_names
        .insert("+14155550143".into(), "Not authorized".into());
    let config = config.validate().unwrap();
    assert_eq!(
        config.allowlist_names.get("+14155550142").unwrap(),
        "Clinic"
    );
    assert!(!config.allowlist_names.contains_key("+14155550143"));
    assert!(config.allow("+14155550142").is_ok());
    assert!(config.allow("+14155550143").is_err());

    let db = Db::open(Connection::open_in_memory().unwrap()).unwrap();
    db.configure(&config).unwrap();
    assert_eq!(db.config().unwrap(), config);
    let mut removed = config;
    removed.allowlist.clear();
    assert!(removed.validate().unwrap().allowlist_names.is_empty());
}

#[test]
fn allowed_number_names_are_bounded_and_unambiguous() {
    let mut config = review(true).config;
    config
        .allowlist_names
        .insert("+14155550142".into(), "x".repeat(101));
    assert!(config.clone().validate().is_err());
    config
        .allowlist_names
        .insert("+14155550142".into(), "Bad\nname".into());
    assert!(config.clone().validate().is_err());
    config
        .allowlist_names
        .insert("+14155550142".into(), "One".into());
    config
        .allowlist_names
        .insert("+1 (415) 555-0142".into(), "Two".into());
    assert!(config.validate().is_err());
}
#[test]
fn limits_cannot_be_disabled() {
    for value in [0., -1., f64::NAN, f64::INFINITY] {
        assert!(Settings {
            budget: value,
            ..Default::default()
        }
        .validate()
        .is_err())
    }
    assert!(Settings {
        seconds: 0,
        ..Default::default()
    }
    .validate()
    .is_err());
}
#[test]
fn requires_fresh_review_and_separate_recording_consent() {
    let mut r = review(true);
    r.draft.record = true;
    assert!(r.authorize(&r.token, false, true).is_err());
    assert!(r.authorize(&r.token, true, false).is_err());
    assert!(r.authorize("unrecognized", true, true).is_err());
    assert!(r.authorize(&r.token, true, true).is_ok());
    r.expires = 0;
    assert!(r.authorize(&r.token, true, true).is_err());
}
#[test]
fn one_click_consumes_token_and_enforces_single_session() {
    let mut e = engine();
    let r = review(false);
    e.review = Some(r.clone());
    let (s, w) = e.start(&r.token, true, false, &[], false, None).unwrap();
    assert!(!s.row.live);
    assert!(w.secrets.is_none());
    assert!(e.start(&r.token, true, false, &[], false, None).is_err());
    let second = review(false);
    e.review = Some(second.clone());
    assert!(e
        .start(&second.token, true, false, &[], false, None)
        .is_err());
    assert_eq!(e.db.history().unwrap().len(), 1);
}
#[test]
fn ticks_stop_on_estimated_spend_and_duration() {
    let mut c = new_call();
    c.config.budget = 0.01;
    c.config.carrier_rate = 0.05;
    c.tick(5900);
    assert_eq!(c.view.row.phase, Phase::Dialing);
    c.tick(6100);
    assert!(*c.stop.borrow());
    assert!(c.view.row.reason.contains("spend"));
    let mut c = new_call();
    c.answer();
    c.tick(300000);
    assert!(c.view.row.reason.contains("Time"));
    let mut c = new_call();
    c.ringing();
    c.tick(180000);
    assert!(c.view.row.reason.contains("Ringing"));
}
#[test]
fn answer_cannot_undo_cancellation() {
    let mut c = new_call();
    c.end("cancel");
    c.answer();
    c.ringing();
    assert_eq!(c.view.row.phase, Phase::Ending);
    assert!(c.view.row.connected.is_none());
}
#[test]
fn sqlite_only_keeps_speech_on_explicit_approval() {
    let e = engine();
    let mut c = new_call();
    c.line("Remote", "private phrase", 0, 0, false);
    c.view.row.phase = Phase::Ended;
    e.db.put(&c.view.row).unwrap();
    assert!(e.db.transcript(&c.view.row.id).is_err());
    let meta = serde_json::to_string(&e.db.history().unwrap()).unwrap();
    for hidden in [
        "private phrase",
        "objective",
        "password",
        "username",
        "token",
        "Northside",
    ] {
        assert!(!meta.contains(hidden))
    }
    e.db.save(&c.view, &c.recap).unwrap();
    assert_eq!(
        e.db.transcript(&c.view.row.id).unwrap()[0].text,
        "private phrase"
    );
    e.db.delete(&c.view.row.id).unwrap();
    assert!(e.db.history().unwrap().is_empty());
}
#[test]
fn interrupted_live_call_blocks_redial_after_restart() {
    let path = std::env::temp_dir().join(format!("switchboard-test-{}.sqlite3", id()));
    {
        let db = Db::open(Connection::open(&path).unwrap()).unwrap();
        db.put(&new_call().view.row).unwrap();
    }
    {
        let db = Db::open(Connection::open(&path).unwrap()).unwrap();
        assert_eq!(db.history().unwrap()[0].phase, Phase::Uncertain);
        let e = Engine { db, ..engine() };
        assert!(e.clear_to_dial().is_err());
    }
    std::fs::remove_file(path).unwrap()
}
#[test]
fn secrets_are_validated_without_echoing() {
    for bad in ["", "with\r\ninjected", "nul\0suffix"] {
        for slot in vault::KEYS {
            let message = vault::validate(slot, bad).unwrap_err();
            assert!(bad.is_empty() || !message.contains(bad))
        }
    }
}

#[test]
fn setup_progress_persists_without_authorizing_or_replacing_live_settings() {
    use crate::setup::{Preferences, Step};
    let path = std::env::temp_dir().join(format!("switchboard-setup-{}.sqlite3", id()));
    let prefs = Preferences {
        step: Step::Privacy,
        voice: "cedar".into(),
        ..Preferences::default()
    };
    let cfg = review(true).config;
    {
        let db = Db::open(Connection::open(&path).unwrap()).unwrap();
        let mut app = Engine { db, ..engine() };
        assert_eq!(app.db.setup().unwrap(), Preferences::default());
        app.db.configure(&cfg).unwrap();
        let pending = review(false);
        app.review = Some(pending.clone());
        assert_eq!(app.save_setup(prefs.clone()).unwrap(), prefs);
        assert!(app.review.is_none());
        assert!(app
            .start(&pending.token, true, false, &[], false, None)
            .is_err());
        assert!(app.current.is_none());
        assert!(app.db.history().unwrap().is_empty());
        for invalid in [
            Preferences {
                version: 2,
                ..prefs.clone()
            },
            Preferences {
                voice: "unrecognized".into(),
                ..prefs.clone()
            },
        ] {
            assert!(app.save_setup(invalid).is_err());
        }
    }
    {
        let db = Db::open(Connection::open(&path).unwrap()).unwrap();
        assert_eq!(db.config().unwrap(), cfg);
        assert_eq!(db.setup().unwrap(), prefs);
        assert!(db.history().unwrap().is_empty());
    }
    std::fs::remove_file(path).unwrap();
}

#[test]
fn changing_the_trunk_requires_fresh_caller_and_media_confirmation() {
    let mut app = engine();
    let original = review(true);
    app.db.configure(&original.config).unwrap();
    app.credentials_changing("openai").unwrap();
    assert_eq!(app.db.config().unwrap(), original.config);
    for slot in ["sip-user", "sip-password"] {
        app.db.configure(&original.config).unwrap();
        app.credentials_changing(slot).unwrap();
        let after = app.db.config().unwrap();
        assert!(!after.verified);
        assert_eq!(after.allowlist, original.config.allowlist);
        assert_eq!(after.caller, original.config.caller);
        assert!(after.allow(&original.draft.destination).is_err());
    }
}

#[test]
fn review_and_diagnostics_cannot_outlive_their_credentials() {
    use crate::setup::{Check, Service, Status};
    let mut app = engine();
    for (slot, changed, unchanged) in [
        ("openai", Service::Openai, Service::Sip),
        ("sip-user", Service::Sip, Service::Openai),
        ("sip-password", Service::Sip, Service::Openai),
    ] {
        app.review = Some(review(true));
        let revision = app.credential_revisions;
        app.credentials_changing(slot).unwrap();
        assert!(app.review.is_none());
        let result = |service: Service| {
            app.checked(
                service,
                revision[service as usize],
                Check::verified("Earlier reply"),
            )
        };
        assert_eq!(result(changed).status, Status::Inconclusive);
        assert_eq!(result(unchanged).status, Status::Verified);
    }
}

#[test]
fn simulation_cannot_record_or_enable_live_defaults() {
    let mut app = engine();
    let mut r = review(false);
    r.draft.record = true;
    r.draft.omit_recording_notice = true;
    let simulation = Review::new(r.draft, r.config).unwrap();
    assert!(!simulation.draft.record && !simulation.draft.omit_recording_notice);
    let token = simulation.token.clone();
    app.review = Some(simulation);
    let (snapshot, worker) = app.start(&token, true, false, &[], false, None).unwrap();
    assert!(!snapshot.capturing && !snapshot.row.recording);
    assert!(worker.secrets.is_none());
    let mut setup = app.db.setup().unwrap();
    setup.record_by_default = true;
    assert!(app.save_setup(setup).is_err());
    assert!(!app.db.setup().unwrap().record_by_default);
}

#[test]
fn greeting_choice_never_grants_consent_or_implies_local_recording() {
    for neutral in [false, true] {
        for record in [false, true] {
            for omit in [false, true] {
                let mut profile = crate::profile::Profile::default();
                profile.identity.owner = "Alex Reed".into();
                profile.identity.neutral = neutral;
                let base = review(true);
                let draft = Draft {
                    record,
                    omit_recording_notice: omit,
                    ..base.draft
                };
                let result = Review::with_profile(draft, base.config, &profile).unwrap();
                assert_eq!(result.intro.contains("AI assistant"), !neutral);
                assert!(result.rules.contains("identify yourself as AI"));
                assert_eq!(result.greeting.contains(RECORD), record && !omit);
                assert_eq!(result.draft.omit_recording_notice, record && omit);
                assert_eq!(
                    result.authorize(&result.token, true, false).is_err(),
                    record
                );
                assert!(result.authorize(&result.token, false, true).is_err());
            }
        }
    }
}

#[test]
#[ignore = "manual desktop smoke test using an isolated, temporary, non-secret OS store entry"]
fn native_store_round_trip() {
    let name = format!("switchboard-qa-{}", id());
    let e = keyring::Entry::new(&name, "test").unwrap();
    let marker = id();
    e.set_password(&marker).unwrap();
    let ok = e.get_password().is_ok_and(|s| s == marker);
    e.delete_credential().unwrap();
    assert!(ok);
    assert!(matches!(e.get_password(), Err(keyring::Error::NoEntry)));
}
