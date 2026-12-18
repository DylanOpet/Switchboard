//! The reviewed voicemail is independent of the live objective. No model call,
//! profile lookup, or arbitrary objective substring is used to generate it.
use crate::{
    domain::{number, Draft, Result, Settings},
    profile::{self, Identity},
};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Clone, Copy, Default, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    None,
    #[default]
    Suggested,
    Custom,
}

#[derive(Clone, Default, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Voicemail {
    pub mode: Mode,
    #[serde(default)]
    pub message: String,
    #[serde(default)]
    pub callback: String,
}

impl Voicemail {
    pub fn validate(&mut self, config: &Settings, live: bool, destination: &str) -> Result<()> {
        if self.mode == Mode::Custom {
            self.message = self
                .message
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ");
            if self.message.is_empty()
                || self.message.contains(['<', '>'])
                || self.message.chars().count() > 1200
            {
                return Err(
                    "Enter a voicemail message of 1–1200 characters without angle brackets.".into(),
                );
            }
            profile::normalize(&mut self.message, 1200)?;
        } else {
            self.message.clear();
        }
        if self.mode == Mode::None {
            self.callback.clear();
        }
        if !self.callback.is_empty() {
            self.callback = number(&self.callback)?;
            if self.callback == destination
                || (live
                    && (self.callback == config.caller
                        || !config.allowlist.contains(&self.callback)))
                || (!live && self.callback != "+14155550188")
            {
                return Err("Choose a different allowed number for voicemail callbacks.".into());
            }
        }
        Ok(())
    }
}

pub fn suggestion(draft: &Draft) -> String {
    if !draft.topic.is_empty() {
        return format!("I’m calling about {}.", draft.topic);
    }
    type Topics = Vec<(Vec<String>, String)>;
    static TOPICS: OnceLock<Topics> = OnceLock::new();
    let topics = TOPICS.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/voicemail-topics.json"))
            .expect("bundled voicemail topics")
    });
    let words = draft
        .objective
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase();
    let words = format!(" {words} ");
    topics
        .iter()
        .find(|(keys, _)| keys.iter().any(|key| words.contains(&format!(" {key} "))))
        .map(|(_, sentence)| sentence.clone())
        .unwrap_or_else(|| "I’m following up on a request.".into())
}

// This exact string is returned with the single-use review token. It is
// withheld from the SIP creation request and never written to call metadata.
pub fn script(draft: &Draft, identity: &Identity) -> Result<Option<String>> {
    let plan = &draft.voicemail;
    let body = match plan.mode {
        Mode::None => return Ok(None),
        Mode::Suggested => suggestion(draft),
        Mode::Custom => plan.message.clone(),
    };
    if body.contains(['<', '>']) {
        return Err("Remove angle brackets from the voicemail or opening topic.".into());
    }
    let mut text = identity.introduction();
    if draft.record && !draft.omit_recording_notice {
        text.push_str(" This call is being recorded.");
    }
    text.push(' ');
    text.push_str(&body);
    if !body.ends_with(['.', '!', '?', '…']) {
        text.push('.');
    }
    let n = &plan.callback;
    if !n.is_empty() {
        let formatted = if n.starts_with("+1") && n.len() == 12 {
            format!("+1 ({}) {}-{}", &n[2..5], &n[5..8], &n[8..])
        } else {
            n.clone()
        };
        text.push_str(&format!(" Please call back at {formatted}."));
    }
    if plan.mode == Mode::Suggested || !n.is_empty() {
        text.push_str(" Thank you.");
    }
    Ok(Some(text))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{domain::Review, profile::Profile, tests::review};
    #[test]
    fn suggested_script_never_copies_a_private_objective_or_looks_up_details() {
        let r = review(true);
        let mut p = Profile::default();
        p.details.phone = "+14155550188".into();
        p.details.email = "sample@example.com".into();
        let mut draft = r.draft;
        draft.objective =
            "Reschedule my dentist appointment, account 19377, birth date August 1.".into();
        let out = Review::with_profile(draft.clone(), r.config.clone(), &p).unwrap();
        assert_eq!(out.voicemail_preview.unwrap(),"Hi, I’m Avery, an AI assistant. I’m calling about rescheduling an appointment. Thank you.");
        draft.objective = "A surchargeable item with case 6789".into();
        assert_eq!(suggestion(&draft), "I’m following up on a request.");
        draft.topic = " a service appointment?! ".into();
        let out = Review::with_profile(draft, r.config, &p).unwrap();
        assert_eq!(
            out.voicemail_preview.unwrap(),
            "Hi, I’m Avery, an AI assistant. I’m calling about a service appointment. Thank you."
        );
    }
    #[test]
    fn custom_callback_is_explicit_and_independent_of_private_phone_or_transfer() {
        let r = review(true);
        let mut p = Profile::default();
        p.identity.neutral = true;
        p.identity.owner = "Alex Reed".into();
        p.identity.pronunciation = "Reed rhymes with seed".into();
        let mut draft = r.draft;
        draft.record = true;
        draft.voicemail = Voicemail {
            mode: Mode::Custom,
            message: " Please confirm\n the time ".into(),
            callback: "+1 (415) 555-0188".into(),
        };
        assert!(Review::with_profile(draft.clone(), r.config.clone(), &p).is_err());
        let mut config = r.config;
        config.allowlist.push("+14155550188".into());
        let approved = Review::with_profile(draft.clone(), config.clone(), &p).unwrap();
        assert!(!approved.handoff.automatic);
        assert!(!approved.greeting.contains("0188"));
        assert_eq!(approved.voicemail_preview.unwrap(), "Hi, this is Avery, Alex Reed’s assistant. This call is being recorded. Please confirm the time. Please call back at +1 (415) 555-0188. Thank you.");
        for invalid in [
            draft.destination.clone(),
            config.caller.clone(),
            "911".into(),
            "+14155550189".into(),
        ] {
            draft.voicemail.callback = invalid;
            assert!(Review::new(draft.clone(), config.clone()).is_err());
        }
        draft.voicemail.mode = Mode::None;
        let off = Review::new(draft, config).unwrap();
        assert!(off.voicemail_preview.is_none());
        assert!(off.draft.voicemail.message.is_empty());
        assert!(off.draft.voicemail.callback.is_empty());
    }
    #[test]
    fn long_approved_body_stays_complete_and_out_of_screening() {
        let r = review(true);
        let mut d = r.draft;
        d.objective = "Cancel all remaining appointments. No need to reschedule.".into();
        d.voicemail.mode = Mode::Custom;
        d.voicemail.message = "A".repeat(1199) + ".";
        let out = Review::new(d, r.config).unwrap();
        assert_eq!(
            suggestion(&out.draft),
            "I’m calling about an appointment cancellation."
        );
        assert!(out
            .voicemail_preview
            .unwrap()
            .ends_with(&out.draft.voicemail.message));
        assert!(!out.greeting.contains(&out.draft.voicemail.message));
    }

    #[test]
    fn untrusted_empty_or_oversized_custom_messages_fail_before_authorization() {
        let r = review(true);
        let mut draft = r.draft;
        draft.voicemail.mode = Mode::Custom;
        for invalid in [
            "   ".to_owned(),
            "x".repeat(1201),
            "foo </say> hello".to_owned(),
            "foo\u{0}bar".to_owned(),
        ] {
            draft.voicemail.message = invalid;
            assert!(Review::new(draft.clone(), r.config.clone()).is_err());
        }
        draft.voicemail.message = "Could you confirm the time?".into();
        draft.omit_recording_notice = true;
        draft.record = true;
        let out = Review::new(draft, r.config).unwrap();
        assert_eq!(
            out.voicemail_preview.unwrap(),
            "Hi, I’m Avery, an AI assistant. Could you confirm the time?"
        );
    }
}
