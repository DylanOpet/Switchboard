#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod audio;
mod domain;
mod engine;
mod examples;
mod live;
mod pickup;
mod playback;
mod profile;
mod provider;
mod recap;
mod setup;
mod storage;
mod vault;
mod voicemail;

use domain::*;
use engine::{lock, Engine, Shared};
use setup::{Check, Preferences, Service};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{Manager, State};

#[tauri::command]
fn settings(state: State<Shared>) -> Result<Settings> {
    lock(&state).db.config()
}

#[tauri::command]
fn setup_state(state: State<Shared>) -> Result<Preferences> {
    lock(&state).db.setup()
}

#[tauri::command]
fn save_setup(state: State<Shared>, prefs: Preferences) -> Result<Preferences> {
    lock(&state).save_setup(prefs)
}

#[tauri::command]
fn open_guide(page: String) -> Result<()> {
    tauri_plugin_opener::open_url(setup::guide(&page)?, None::<&str>)
        .map_err(|_| "Could not open your default browser.".into())
}

#[tauri::command]
fn assistant_profile() -> Result<profile::Summary> {
    Ok(profile::read()?.summary())
}
#[tauri::command]
fn profile_details(state: State<Shared>, revision: String) -> Result<profile::Details> {
    let e = lock(&state);
    e.available()?;
    let p = profile::read()?;
    if p.revision != revision {
        return Err("The profile changed. Reopen it before editing.".into());
    }
    Ok(p.details)
}
#[tauri::command]
fn save_profile(
    state: State<Shared>,
    revision: String,
    identity: profile::Identity,
    details: Option<profile::Details>,
) -> Result<profile::Summary> {
    let mut e = lock(&state);
    e.available()?;
    let saved = profile::save(&revision, identity, details)?;
    e.review = None;
    Ok(saved)
}
#[tauri::command]
fn configure(state: State<Shared>, config: Settings) -> Result<Settings> {
    let mut g = lock(&state);
    g.available()?;
    let c = config.validate()?;
    g.db.configure(&c)?;
    g.review = None;
    Ok(c)
}
#[tauri::command]
fn credentials() -> [bool; 3] {
    vault::KEYS.map(|k| vault::read(k).is_ok())
}
#[tauri::command]
fn credential_status() -> vault::Status {
    vault::status()
}
#[tauri::command]
fn stage_paste(
    state: State<Shared>,
    pastes: State<Arc<vault::Pastes>>,
    slot: String,
) -> Result<String> {
    lock(&state).available()?;
    let id = pastes.copy(&slot)?;
    let pending = Arc::clone(&pastes);
    let expires = id.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(vault::PASTE_LIFETIME).await;
        let _ = pending.take(&slot, &expires);
    });
    Ok(id)
}
#[tauri::command]
fn discard_paste(pastes: State<Arc<vault::Pastes>>, slot: String, id: String) {
    let _ = pastes.take(&slot, &id);
}
#[tauri::command]
fn credential(
    state: State<Shared>,
    pastes: State<Arc<vault::Pastes>>,
    slot: String,
    clear: bool,
    paste: Option<String>,
) -> Result<()> {
    let mut g = lock(&state);
    g.available()?;
    let staged = paste.map(|id| pastes.take(&slot, &id)).transpose()?;
    g.credentials_changing(&slot)?;
    vault::update(&slot, clear, staged)
}
#[tauri::command]
async fn check_connection(state: State<'_, Shared>, service: Service) -> Result<Check> {
    let (revision, host) = {
        let e = lock(&state);
        e.available()?;
        (
            e.credential_revisions[service as usize],
            e.db.config()?.host,
        )
    };
    // No engine lock across network I/O. Both probes are read-only.
    let result = match service {
        Service::Openai => live::validate_key().await,
        Service::Sip => tokio::time::timeout(Duration::from_secs(10), provider::probe(&host))
            .await
            .unwrap_or_else(|_| {
                Ok(Check::inconclusive(
                    "SIP credential check timed out. Check your network and try again.",
                ))
            }),
    };
    Ok(lock(&state).checked(service, revision, result.unwrap_or_else(Check::failed)))
}
#[tauri::command]
async fn validate(state: State<'_, Shared>, sip: bool) -> Result<String> {
    let service = if sip { Service::Sip } else { Service::Openai };
    let result = check_connection(state, service).await?;
    if result.status == setup::Status::Verified {
        Ok(result.message)
    } else {
        Err(result.message)
    }
}
#[tauri::command]
fn review(state: State<Shared>, draft: Draft) -> Result<Review> {
    let mut e = lock(&state);
    e.available()?;
    e.review = None;
    let saved = if draft.live {
        profile::read()?
    } else {
        profile::read().unwrap_or_default()
    };
    let r = Review::with_profile(draft, e.db.config()?, &saved)?;
    if r.draft.live {
        e.clear_to_dial()?;
        vault::Secrets::load()?;
    }
    e.review = Some(r.clone());
    Ok(r)
}
#[tauri::command]
fn authorize(
    state: State<Shared>,
    token: String,
    confirmed: bool,
    consent: bool,
    fields: Vec<profile::Field>,
    auto_handoff: bool,
    scenario: Option<Rehearsal>,
) -> Result<Snapshot> {
    let (v, w) = lock(&state).start(&token, confirmed, consent, &fields, auto_handoff, scenario)?;
    engine::launch(state.inner().clone(), w);
    Ok(v)
}
#[tauri::command]
fn snapshot(state: State<Shared>) -> Option<Snapshot> {
    lock(&state).current.as_ref().map(Call::snapshot)
}
#[tauri::command]
fn control(state: State<Shared>, id: String, kind: String, value: String) -> Result<()> {
    let mut e = lock(&state);
    let c = e
        .current
        .as_mut()
        .filter(|c| c.view.row.id == id)
        .ok_or("Call changed.")?;
    if kind == "hangup" {
        c.end("Ended by operator");
        return Ok(());
    }
    if kind == "stopRecording" && c.view.capturing {
        c.view.capturing = false;
        c.view.notice = "Recording stopped. Existing audio remains on this device.".into();
        return Ok(());
    }
    if c.view.row.phase != Phase::Connected {
        return Err("Wait for a connected call.".into());
    }
    if kind == "keepWaiting" && value.is_empty() && c.view.screening_remaining.is_some() {
        c.listener.keep_waiting();
        c.view.screening_remaining = None;
        return Ok(());
    }
    if kind == "personAnswered" && value.is_empty() {
        return c.person_answered();
    }
    if kind == "sendVoicemail" && value.is_empty() {
        return c.request_voicemail();
    }
    if c.listener.stage.automated()
        && matches!(
            kind.as_str(),
            "transfer" | "callback" | "handoff" | "detail"
        )
    {
        return Err("Wait for a person to answer before sharing details or transferring.".into());
    }
    if c.listener.stage.mailbox() && matches!(kind.as_str(), "context" | "instruct") {
        return Err("Only the reviewed message can be sent during voicemail.".into());
    }
    let cmd = match kind.as_str() {
        "tone"
            if !c.listener.stage.mailbox()
                && value.len() == 1
                && "0123456789*#ABCD".contains(&value) =>
        {
            Control::Tone(value.chars().next().unwrap())
        }
        "instruct" | "context"
            if !value.trim().is_empty()
                && value.len() <= 500
                && !vault::looks_like_api_key(&value) =>
        {
            if kind == "context" {
                Control::Context(value.trim().into())
            } else {
                Control::Instruction(value.trim().into())
            }
        }
        "transfer" => return c.queue_transfer(Some(&value)),
        "handoff" if value.is_empty() => return c.queue_transfer(None),
        "callback" if value.is_empty() => return c.request_callback(),
        "detail" => {
            let field = serde_json::from_value(serde_json::Value::String(value))
                .map_err(|_| "Choose a saved detail.")?;
            c.detail(field, profile::read()?)?
        }
        _ => return Err("Invalid control or message. Use at most 500 UTF-8 bytes.".into()),
    };
    c.controls
        .try_send(cmd)
        .map_err(|_| "Control unavailable. Check the call state.")?;
    c.view.notice = match kind.as_str() {
        "detail" => "Sending selected detail…",
        "tone" => "Sending tone…",
        "context" => "Sending context…",
        _ => "Sending instruction…",
    }
    .into();
    Ok(())
}
#[tauri::command]
fn history(state: State<Shared>) -> Result<Vec<Record>> {
    lock(&state).db.history()
}
#[tauri::command]
fn call_recap(state: State<Shared>, id: String) -> Result<recap::State> {
    let e = lock(&state);
    if let Some(c) = e.current.as_ref().filter(|c| c.view.row.id == id) {
        return Ok(c.recap.clone());
    }
    e.db.recap(&id)
}
#[tauri::command]
fn example_summary(state: State<Shared>, scenario: Rehearsal) -> Result<Snapshot> {
    lock(&state).example(scenario)
}
#[tauri::command]
fn transcript(state: State<Shared>, id: String) -> Result<Vec<Line>> {
    lock(&state).db.transcript(&id)
}
#[tauri::command]
fn approve_transcript(state: State<Shared>, id: String) -> Result<()> {
    let mut e = lock(&state);
    e.available()?;
    let c = e
        .current
        .as_ref()
        .filter(|c| c.view.row.id == id && !c.view.lines.is_empty())
        .ok_or("Transcript no longer in memory.")?;
    e.db.save(&c.view, &c.recap)?;
    e.call().view.row.saved = true;
    Ok(())
}
#[tauri::command]
fn discard(state: State<Shared>) -> Result<()> {
    let mut e = lock(&state);
    e.available()?;
    e.current = None;
    e.review = None;
    Ok(())
}
#[tauri::command]
fn remove(state: State<Shared>, id: String) -> Result<()> {
    let mut e = lock(&state);
    e.available()?;
    let row =
        e.db.history()?
            .into_iter()
            .find(|r| r.id == id)
            .ok_or("Entry missing.")?;
    if row.phase == Phase::Uncertain || row.phase.busy() {
        return Err("Resolve the call before removing it.".into());
    }
    if row.recording {
        uuid::Uuid::parse_str(&id).map_err(|_| "Invalid record ID.")?;
        for role in ["assistant", "remote"] {
            let path = e.dir.join(format!("{id}-{role}.wav"));
            if let Err(err) = std::fs::remove_file(path) {
                if err.kind() != std::io::ErrorKind::NotFound {
                    return Err("Unable to remove local recording.".into());
                }
            }
        }
    }
    e.db.delete(&id)?;
    if e.current.as_ref().is_some_and(|c| c.view.row.id == id) {
        e.current = None
    }
    Ok(())
}
#[tauri::command]
async fn resolve(state: State<'_, Shared>, id: String, manual: bool) -> Result<()> {
    let mut r = {
        let e = lock(&state);
        e.available()?;
        e.db.history()?
            .into_iter()
            .find(|r| r.id == id && r.phase == Phase::Uncertain)
            .ok_or("Entry missing.")?
    };
    if !manual {
        live::recover(
            r.session
                .as_deref()
                .ok_or("Check your carrier for an active call.")?,
        )
        .await?;
    }
    r.phase = Phase::Failed;
    r.reason.push_str(if manual {
        " · Operator confirmed termination"
    } else {
        " · Hang-up accepted"
    });
    let mut e = lock(&state);
    e.db.put(&r)?;
    if let Some(c) = e.current.as_mut().filter(|c| c.view.row.id == id) {
        c.view.row = r
    }
    Ok(())
}
// Both a window close and application quit must leave the worker alive to
// finalize the recording, receive final usage and persist the call outcome.
fn defer_shutdown(engine: &mut Engine) -> bool {
    let Some(call) = engine.current.as_mut().filter(|c| c.view.row.phase.busy()) else {
        return false;
    };
    if call.view.row.phase != Phase::Ending {
        call.end("Close or quit requested");
        call.view.notice = "Ending the call. Close again after finalization.".into();
    }
    true
}

const QUIT: &str = "switchboard.quit";

fn macos_menu<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> tauri::Result<tauri::menu::Menu<R>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};
    // The predefined macOS Quit selector invokes AppKit's terminate: directly.
    // Preserve the standard menus and route its last app-menu item via Tauri.
    let menu = Menu::default(app)?;
    let menus = menu.items()?;
    let application = menus
        .first()
        .and_then(MenuItemKind::as_submenu)
        .ok_or(tauri::Error::UnexpectedMenuKind)?;
    let items = application.items()?;
    let quit = items
        .last()
        .and_then(MenuItemKind::as_predefined_menuitem)
        .ok_or(tauri::Error::UnexpectedMenuKind)?;
    let replacement = MenuItem::with_id(app, QUIT, quit.text()?, true, Some("CmdOrCtrl+Q"))?;
    application.remove(quit)?;
    application.append(&replacement)?;
    Ok(menu)
}

fn main() {
    let mut context = tauri::generate_context!();
    // Tauri derives app-local SQLite, recording, webview and single-instance
    // namespaces from this identifier. Keep them aligned with native keyring.
    context.config_mut().identifier = setup::APP_ID.into();
    let builder = tauri::Builder::default();
    let builder = if cfg!(target_os = "macos") {
        builder.menu(macos_menu).on_menu_event(|app, event| {
            if event.id().as_ref() == QUIT {
                app.exit(0);
            }
        })
    } else {
        builder
    };
    let app = builder
        .manage(Arc::new(vault::Pastes::default()))
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }))
        .setup(|app| {
            let root = app.path().app_local_data_dir()?;
            std::fs::create_dir_all(&root)?;
            let db = storage::Db::open(rusqlite::Connection::open(
                root.join("switchboard.sqlite3"),
            )?)
            .map_err(std::io::Error::other)?;
            let engine = Engine {
                db,
                dir: root.join("recordings"),
                review: None,
                current: None,
                credential_revisions: [0; 2],
            };
            #[cfg(debug_assertions)]
            let engine = {
                let mut e = engine;
                if std::env::args_os().any(|a| a == "--summary-demo") {
                    e.example(Rehearsal::Appointment)?;
                    if let Some(window) = app.get_webview_window("main") {
                        window.set_title(concat!(
                            "Switchboard · ",
                            env!("CARGO_PKG_VERSION"),
                            " Test"
                        ))?;
                    }
                }
                e
            };
            app.manage(Arc::new(Mutex::new(engine)));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            settings,
            setup_state,
            save_setup,
            open_guide,
            credential_status,
            check_connection,
            assistant_profile,
            profile_details,
            save_profile,
            configure,
            credentials,
            credential,
            stage_paste,
            discard_paste,
            validate,
            review,
            authorize,
            snapshot,
            control,
            history,
            transcript,
            playback::recording_info,
            playback::recording_chunk,
            call_recap,
            example_summary,
            approve_transcript,
            discard,
            remove,
            resolve
        ])
        .build(context)
        .expect("Switchboard failed to start");
    app.run(|app, event| {
        let busy = || {
            app.try_state::<Shared>()
                .is_some_and(|state| defer_shutdown(&mut lock(&state)))
        };
        match event {
            tauri::RunEvent::WindowEvent {
                event: tauri::WindowEvent::CloseRequested { api, .. },
                ..
            } if busy() => api.prevent_close(),
            tauri::RunEvent::ExitRequested { api, .. } if busy() => api.prevent_exit(),
            _ => {}
        }
    });
}

#[cfg(test)]
mod tests;

#[test]
fn shutdown_waits_for_finalization_and_signals_only_once() {
    let mut app = tests::engine();
    assert!(!defer_shutdown(&mut app));
    for phase in [
        Phase::Dialing,
        Phase::Ringing,
        Phase::Connected,
        Phase::Ending,
    ] {
        let mut call = tests::new_call();
        if phase == Phase::Ending {
            call.end("Ended by operator");
        } else {
            call.view.row.phase = phase;
            call.view.capturing = true;
        }
        let mut stop = call.stop.subscribe();
        app.current = Some(call);
        assert!(defer_shutdown(&mut app));
        assert_eq!(stop.has_changed().unwrap(), phase != Phase::Ending);
        assert!(*stop.borrow_and_update());
        assert_eq!(app.call().view.row.phase, Phase::Ending);
        assert!(!app.call().view.capturing);
        if phase == Phase::Ending {
            assert_eq!(app.call().view.row.reason, "Ended by operator");
        }
        assert!(defer_shutdown(&mut app));
        assert!(!stop.has_changed().unwrap());
        for terminal in [Phase::Ended, Phase::Failed, Phase::Uncertain] {
            app.call().view.row.phase = terminal;
            assert!(!defer_shutdown(&mut app));
            assert!(!stop.has_changed().unwrap());
        }
    }
}
