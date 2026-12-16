use crate::domain::Result;
use keyring::{Entry, Error};
use serde::Serialize;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};
use zeroize::{Zeroize, Zeroizing};
pub const KEYS: [&str; 3] = ["openai", "sip-user", "sip-password"];
pub type Secret = Zeroizing<String>;
const ERROR: &str = "Cannot access the native credential store. Unlock it and try again.";
const CLEAR_MANUALLY: &str = "Stored. Clear the clipboard manually.";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    Stored,
    Missing,
    Locked,
    Invalid,
}

#[derive(Serialize)]
#[serde(rename_all = "kebab-case")]
pub struct Status {
    openai: State,
    sip_user: State,
    sip_password: State,
}

fn entry(slot: &str) -> Result<Entry> {
    if !KEYS.contains(&slot) {
        return Err("Unknown credential.".into());
    }
    Entry::new(crate::setup::APP_ID, slot).map_err(|_| ERROR.into())
}

fn decode(slot: &str, raw: keyring::Result<String>) -> std::result::Result<Secret, State> {
    match raw {
        Ok(text) => {
            let value = Zeroizing::new(text);
            validate(slot, &value).map_err(|_| State::Invalid)?;
            Ok(value)
        }
        Err(Error::NoEntry) => Err(State::Missing),
        Err(Error::BadEncoding(mut bytes)) => {
            bytes.zeroize();
            Err(State::Invalid)
        }
        Err(_) => Err(State::Locked),
    }
}

fn load(slot: &str) -> std::result::Result<Secret, State> {
    let e = entry(slot).map_err(|_| State::Locked)?;
    decode(slot, e.get_password())
}

pub fn status() -> Status {
    let [openai, sip_user, sip_password] = KEYS.map(|slot| match load(slot) {
        Ok(_) => State::Stored,
        Err(state) => state,
    });
    Status {
        openai,
        sip_user,
        sip_password,
    }
}

pub fn read(slot: &str) -> Result<Secret> {
    load(slot).map_err(|state| match state {
        State::Missing => "Set the required credentials in Settings first.".into(),
        State::Invalid => "A saved credential is invalid. Replace it in Settings.".into(),
        _ => ERROR.into(),
    })
}

// Catch accidental key pastes in public wording, operator messages and SIP slots.
pub fn looks_like_api_key(input: &str) -> bool {
    input.match_indices("sk-").any(|(index, _)| {
        if index > 0 && input.as_bytes()[index - 1].is_ascii_alphanumeric() {
            return false;
        }
        let rest = &input[index + 3..];
        rest.starts_with("proj-")
            || rest.starts_with("svcacct-")
            || rest.starts_with("admin-")
            || rest
                .bytes()
                .take_while(u8::is_ascii_graphic)
                .take(18)
                .count()
                == 18
    })
}
pub fn validate(slot: &str, value: &str) -> Result<()> {
    if value.is_empty() || value.contains(['\r', '\n', '\0']) {
        return Err("Use a nonempty, single-line credential.".into());
    }
    if slot != "openai" && looks_like_api_key(value) {
        return Err("Use a SIP credential here. Import your OpenAI key separately.".into());
    }
    match slot {
        "openai"
            if value.starts_with("sk-")
                && value.len() > 20
                && value.bytes().all(|b| b.is_ascii_graphic()) =>
        {
            Ok(())
        }
        "sip-user"
            if value.len() <= 256
                && value
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b)) =>
        {
            Ok(())
        }
        "sip-password" if value.len() <= 4096 => Ok(()),
        _ => Err("Unexpected credential format. Check which value you copied.".into()),
    }
}
fn store_error(error: Error) -> &'static str {
    match error {
        Error::TooLong(_, _) => "This credential is too long for this device’s credential store. Choose a shorter credential with your provider, then import it again.",
        _ => ERROR,
    }
}

// A password field holds only a fixed mask. The clipboard snapshot stays here
// until its matching Import, even when the next SIP value is already copied.
pub const PASTE_LIFETIME: Duration = Duration::from_secs(90);
struct Paste {
    id: String,
    value: Secret,
    created: Instant,
}

#[derive(Default)]
pub struct Pastes(Mutex<HashMap<String, Paste>>);

impl Pastes {
    fn stage(&self, slot: &str, value: Secret) -> Result<String> {
        validate(slot, &value)?;
        let id = uuid::Uuid::new_v4().to_string();
        self.0.lock().unwrap_or_else(|e| e.into_inner()).insert(
            slot.to_owned(),
            Paste {
                id: id.clone(),
                value,
                created: Instant::now(),
            },
        );
        Ok(id)
    }

    pub fn copy(&self, slot: &str) -> Result<String> {
        self.stage(slot, clipboard_value()?)
    }

    pub fn take(&self, slot: &str, id: &str) -> Result<Secret> {
        let mut entries = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if entries.get(slot).is_some_and(|p| p.id == id) {
            if let Some(p) = entries
                .remove(slot)
                .filter(|p| p.created.elapsed() < PASTE_LIFETIME)
            {
                return Ok(p.value);
            }
        }
        Err("This paste expired. Paste again to import.".into())
    }
}

fn clipboard_value() -> Result<Secret> {
    let mut clip = arboard::Clipboard::new()
        .map_err(|_| "Clipboard unavailable. Check clipboard permissions and try again.")?;
    Ok(Zeroizing::new(
        clip.get_text()
            .map_err(|_| "Copy the credential as plain text first.")?,
    ))
}

pub fn update(slot: &str, clear: bool, staged: Option<Secret>) -> Result<()> {
    let key = entry(slot)?;
    if clear {
        return match key.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            _ => Err(ERROR.into()),
        };
    }
    // Only Rust reads the OS clipboard. Do not return the contents or native errors to the webview.
    let value = match staged {
        Some(value) => value,
        None => clipboard_value()?,
    };
    validate(slot, &value)?;
    key.set_password(&value).map_err(store_error)?;
    let mut clip = arboard::Clipboard::new().map_err(|_| CLEAR_MANUALLY)?;
    clear_if_unchanged(&value, clip.get_text().map(Zeroizing::new).ok(), || {
        clip.clear().is_ok()
    })
}

fn clear_if_unchanged(
    value: &str,
    current: Option<Secret>,
    clear: impl FnOnce() -> bool,
) -> Result<()> {
    let current = current.ok_or(CLEAR_MANUALLY)?;
    if current.as_str() == value && !clear() {
        return Err(CLEAR_MANUALLY.into());
    }
    Ok(())
}

pub struct Secrets {
    pub api: Secret,
    pub user: Secret,
    pub pass: Secret,
    pub details: Secret,
}
impl Secrets {
    pub fn load() -> Result<Self> {
        Ok(Self {
            api: read(KEYS[0])?,
            user: read(KEYS[1])?,
            pass: read(KEYS[2])?,
            details: Secret::default(),
        })
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn pastes_are_validated_single_use_and_bound_to_their_field() {
        let pastes = Pastes::default();
        let sample = || Zeroizing::new("sample".to_string());
        assert!(pastes.stage("openai", sample()).is_err());
        let stale = pastes.stage("sip-user", sample()).unwrap();
        let id = pastes.stage("sip-user", sample()).unwrap();
        assert!(pastes.take("sip-password", &id).is_err());
        assert!(pastes.take("sip-user", &stale).is_err());
        assert_eq!(*pastes.take("sip-user", &id).unwrap(), "sample");
        assert!(pastes.take("sip-user", &id).is_err());
        let id = pastes.stage("sip-user", sample()).unwrap();
        pastes
            .0
            .lock()
            .unwrap()
            .get_mut("sip-user")
            .unwrap()
            .created -= PASTE_LIFETIME;
        assert!(pastes.take("sip-user", &id).is_err());
        assert!(pastes.0.lock().unwrap().is_empty());
    }
    use super::*;

    #[test]
    fn oversized_credentials_report_size_without_revealing_native_details() {
        let message = store_error(Error::TooLong("private diagnostic".into(), 2560));
        assert!(message.contains("too long"));
        assert!(!message.contains("private diagnostic"));
        assert_eq!(store_error(Error::NoEntry), ERROR);
    }

    #[test]
    fn status_distinguishes_bad_data_from_locked_storage_without_native_errors() {
        let locked = Error::NoStorageAccess(Box::new(std::io::Error::other("private diagnostic")));
        let summary = Status {
            openai: decode("openai", Err(locked)).unwrap_err(),
            sip_user: decode("sip-user", Err(Error::NoEntry)).unwrap_err(),
            sip_password: decode("sip-password", Err(Error::BadEncoding(vec![255]))).unwrap_err(),
        };
        assert_eq!(
            serde_json::to_value(summary).unwrap(),
            serde_json::json!({
                "openai":"locked", "sip-user":"missing", "sip-password":"invalid"
            })
        );
        assert_eq!(
            decode("openai", Ok("sample".into())).unwrap_err(),
            State::Invalid
        );
        assert_eq!(serde_json::to_string(&State::Stored).unwrap(), "\"stored\"");
        assert!(decode("sip-user", Ok("sample".into())).is_ok());
    }

    #[test]
    fn import_does_not_clear_unrelated_clipboard_content() {
        let sample = || Some(Zeroizing::new("sample".to_string()));
        assert!(clear_if_unchanged("sample", sample(), || true).is_ok());
        assert!(clear_if_unchanged("other", sample(), || panic!("clipboard changed")).is_ok());
        assert_eq!(
            clear_if_unchanged("sample", sample(), || false).unwrap_err(),
            CLEAR_MANUALLY
        );
        assert_eq!(
            clear_if_unchanged("sample", None, || panic!("no read-back")).unwrap_err(),
            CLEAR_MANUALLY
        );
    }

    #[test]
    fn openai_credentials_cannot_be_used_for_sip() {
        for prefix in ["proj-", "svcacct-", "admin-", ""] {
            let candidate = format!("sk-{prefix}{}", "x".repeat(23));
            assert!(looks_like_api_key(&format!("Please use {candidate}")));
            for slot in ["sip-user", "sip-password"] {
                assert!(!validate(slot, &candidate).unwrap_err().contains(&candidate));
            }
        }
        assert!(!looks_like_api_key("Ask the desk-team@example.invalid."));
    }
}
