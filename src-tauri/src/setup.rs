//! Setup stores only a closed set of progress and default choices. Neither
//! credentials nor call authorization can be represented by a preference.
use crate::domain::{validate_voice, Result};
use serde::{Deserialize, Serialize};

pub const APP_ID: &str = if cfg!(debug_assertions) {
    "io.github.dylanopet.switchboard.dev"
} else {
    "io.github.dylanopet.switchboard"
};

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Step {
    #[default]
    Welcome,
    Assistant,
    Owner,
    Greeting,
    Openai,
    Telnyx,
    Sip,
    Security,
    Outbound,
    CallerId,
    Limits,
    Privacy,
    Review,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Preferences {
    pub version: u8,
    pub step: Step,
    pub finished: bool,
    #[serde(default)]
    pub auto_recap: bool,
    pub record_by_default: bool,
    pub announce_by_default: bool,
    pub voice: String,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            version: 1,
            step: Step::Welcome,
            finished: false,
            auto_recap: false,
            record_by_default: false,
            announce_by_default: true,
            voice: "marin".into(),
        }
    }
}

impl Preferences {
    pub fn validate(&self) -> Result<()> {
        if self.version != 1 {
            return Err("These settings need a different version of Switchboard.".into());
        }
        validate_voice(&self.voice)
    }
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    Openai,
    Sip,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Verified,
    Inconclusive,
    Failed,
}

#[derive(Debug, Serialize)]
pub struct Check {
    pub status: Status,
    pub message: String,
}

impl Check {
    pub fn verified(message: &'static str) -> Self {
        Self {
            status: Status::Verified,
            message: message.into(),
        }
    }
    pub fn inconclusive(message: &'static str) -> Self {
        Self {
            status: Status::Inconclusive,
            message: message.into(),
        }
    }
    pub fn failed(message: String) -> Self {
        Self {
            status: Status::Failed,
            message,
        }
    }
}

// Resolve page identifiers in Rust. The webview never supplies the URL,
// program, arguments, query parameters, fragments or a path to a local file.
pub fn guide(page: &str) -> Result<&'static str> {
    match page {
        "openaiKeys" => Ok("https://platform.openai.com/api-keys"),
        "openaiBilling" => Ok("https://platform.openai.com/settings/organization/billing/overview"),
        "telnyx" => Ok("https://portal.telnyx.com/"),
        "telnyxVerifiedNumbers" => Ok("https://portal.telnyx.com/#/numbers/verified-numbers"),
        "telnyxLevels" => Ok("https://portal.telnyx.com/#/account/account-levels"),
        "telnyxVerification" => {
            Ok("https://support.telnyx.com/en/articles/1130595-account-verification")
        }
        "telnyxSecurity" => Ok("https://support.telnyx.com/en/articles/4404575-tls-and-srtp"),
        "telnyxOutbound" => Ok("https://support.telnyx.com/en/articles/4404448-sip-connection-inbound-outbound-settings"),
        "telnyxProfiles" => Ok("https://portal.telnyx.com/#/outbound-profiles"),
        "telnyxNumbers" => Ok("https://portal.telnyx.com/#/voice/my-numbers"),
        "telnyxConnections" => Ok("https://portal.telnyx.com/#/voice/connections"),
        "sipDocs" => Ok("https://developers.openai.com/api/docs/guides/voice-sip"),
        "telnyxDocs" => {
            Ok("https://support.telnyx.com/en/articles/8096455-how-to-configure-a-sip-trunk")
        }
        "profiles" => {
            Ok("https://support.telnyx.com/en/articles/4320411-more-about-outbound-voice-profiles")
        }
        _ => Err("Choose a supported setup guide.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn fresh_setup_is_private_and_uses_the_public_wire_format() {
        assert_eq!(
            serde_json::to_value(Preferences::default()).unwrap(),
            json!({
                "version": 1, "step": "welcome", "finished": false,
                "autoRecap": false, "recordByDefault": false, "announceByDefault": true, "voice": "marin"
            })
        );
        for id in [
            "assistant",
            "owner",
            "greeting",
            "openai",
            "telnyx",
            "sip",
            "security",
            "outbound",
            "callerId",
            "limits",
            "privacy",
            "review",
        ] {
            let stage: Step = serde_json::from_value(json!(id)).unwrap();
            assert_eq!(serde_json::to_value(stage).unwrap(), id);
        }
        let mut prefs = serde_json::to_value(Preferences::default()).unwrap();
        prefs["step"] = json!("arbitrary private text");
        assert!(serde_json::from_value::<Preferences>(prefs.clone()).is_err());
        prefs["step"] = json!("welcome");
        prefs["details"] = json!("unrecognized data");
        assert!(serde_json::from_value::<Preferences>(prefs).is_err());
    }

    #[test]
    fn setup_links_are_exact_and_https_only() {
        for page in [
            "openaiKeys",
            "openaiBilling",
            "telnyx",
            "sipDocs",
            "telnyxDocs",
            "telnyxVerification",
            "telnyxSecurity",
            "telnyxOutbound",
            "profiles",
        ] {
            let url = guide(page).unwrap();
            assert!(url.starts_with("https://"));
            assert!(!url.contains(['?', '#', '@']));
        }
        for (page, path) in [
            ("telnyxNumbers", "voice/my-numbers"),
            ("telnyxConnections", "voice/connections"),
            ("telnyxProfiles", "outbound-profiles"),
            ("telnyxVerifiedNumbers", "numbers/verified-numbers"),
            ("telnyxLevels", "account/account-levels"),
        ] {
            let url = guide(page).unwrap();
            assert_eq!(url, format!("https://portal.telnyx.com/#/{path}"));
            assert!(!url.contains(['?', '@']));
        }
        for page in [
            "",
            "https://portal.telnyx.com/",
            "telnyx?to=other",
            "file:///",
            "openaiKeys\n",
        ] {
            assert!(guide(page).is_err());
        }
    }

    #[test]
    fn package_and_runtime_use_isolated_namespaces() {
        let manifest: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let release = manifest["identifier"].as_str().unwrap();
        assert_eq!(release, "io.github.dylanopet.switchboard");
        if cfg!(debug_assertions) {
            assert_eq!(APP_ID, format!("{release}.dev"));
        } else {
            assert_eq!(APP_ID, release);
        }
    }
}
