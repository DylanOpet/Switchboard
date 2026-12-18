//! What we can infer *after* the SIP leg answers. Neither an answer nor
//! silence proves that a person or mailbox picked up. All clocks use the
//! call's monotonic elapsed time, never a timestamp supplied by the peer.
pub(crate) mod tone;
use crate::domain::{Call, Control, Phase};
use serde::{Deserialize, Serialize};
use zeroize::Zeroizing;

#[cfg(test)]
mod tests;

pub const fn default_timeout() -> u32 {
    90
}

/// Retain an outcome, never the approved text. Even a full transcript
/// and outgoing audio don't establish what the remote system saved.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VoicemailStatus {
    Disabled,
    NotSent,
    Unverified,
    Incomplete,
    Attempted,
}

#[derive(Clone, Copy, Default, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Pickup {
    #[default]
    Unknown,
    Screening,
    Waiting,
    Conversation,
    Hold,
    PhoneMenu,
    Voicemail,
    WaitingTone,
    SendingMessage,
    LeavingMessage,
    MailboxMenu,
}
impl Pickup {
    pub fn automated(self) -> bool {
        matches!(self, Self::Screening | Self::Waiting | Self::PhoneMenu) || self.mailbox()
    }
    pub fn mailbox(self) -> bool {
        matches!(
            self,
            Self::Voicemail
                | Self::WaitingTone
                | Self::SendingMessage
                | Self::LeavingMessage
                | Self::MailboxMenu
        )
    }
}
#[derive(Default)]
pub struct Listener {
    pub stage: Pickup,
    script: Option<Zeroizing<String>>,
    // No raw audio or message is added to a call record. The rolling text
    // is only used to assemble short, fragmented remote prompts.
    remote: String,
    last_word: Option<u64>,
    // Late transcript deltas can identify a mailbox just after the beep.
    // An unrelated tone from an earlier prompt must never be reused.
    turn_start: u64,
    possible_answer_at: Option<u64>,
    last_activity: u64,
    last_output: Option<u64>,
    last_tone: Option<u64>,
    // A screener can announce the result, invite a message and describe
    // the tone in separate turns. Never carry this evidence to a person.
    screening_result: Option<ScreeningResult>,
    mailbox_unavailable: bool,
    recording_invited: bool,
    tone: tone::Tone,
    since: u64,
    keep_waiting: bool,
    person: bool,
    sent_at: Option<u64>,
    // Reflected speech and application instructions are independent signals.
    // A brief filler must not count as a message.
    independent_audio_ms: u64,
    manual: bool,
    output_audio: bool,
    playout_until: u64,
}
#[derive(PartialEq, Debug)]
enum Action {
    Wait,
    RequestMessage,
    End(&'static str),
}

fn words(s: &str) -> String {
    s.split(|c: char| !c.is_alphanumeric())
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase()
}
fn any(text: &str, phrases: &[&str]) -> bool {
    phrases.iter().any(|p| text.contains(p))
}
fn screening(text: &str) -> bool {
    any(
        text,
        &[
            "name and reason for calling",
            "name and the reason for calling",
            "name and your reason for calling",
            "name and reason you",
            "name and why you re calling",
            "name and purpose of your call",
            "name and the purpose of your call",
            "state your name and why",
            "record your name and why",
            "say your name and why",
            "google screening service",
            "google call screening",
            "google s call screening",
            "say why you re calling",
            "please say your name after the tone",
            "record your name at the tone",
            "say your name and i ll try to connect you",
        ],
    )
}
fn recording_prompt(text: &str) -> bool {
    // A mere mention of voicemail, or a request to record a name, is
    // insufficient. Require a recognizable mailbox prompt.
    any(
        text,
        &[
            "please leave a message",
            "please leave your message",
            "please record your message",
            "please record a message",
            "record your message at the",
            "record a message after the",
            "at the beep record your message",
            "at the tone record your message",
            "record your message after",
            "record a message at the",
            "leave me a message after",
            "leave me a message at",
            "leave your name and number after",
            "leave your name and number at",
            "at the tone please record",
            "at the beep please leave",
            "after the tone please leave",
            "leave a message after",
            "leave your message after",
            "leave a message at the",
            "leave your message at the",
        ],
    )
}

fn mailbox_announcement(text: &str) -> bool {
    any(
        text,
        &[
            "forwarded to an automatic voice",
            "forwarded to an automated voice",
            "forwarded to voicemail",
            "forwarded to voice mail",
            "you have reached the voicemail",
            "you ve reached the voicemail",
            "you have reached the voice mail",
            "you ve reached the voice mail",
        ],
    )
}

// The announcement and hold music can precede the mailbox by minutes.
// A menu option leading to voicemail is not itself a recording invitation.
fn business_greeting(text: &str) -> bool {
    any(
        text,
        &[
            "appreciate your patience",
            "thank you for your patience",
            "thank you for calling",
            "thanks for calling",
            "welcome to ",
            "you have reached",
            "you ve reached",
            "currently assisting",
            "we are closed",
            "our business hours",
            "our office is",
            "currently unavailable",
            "please listen carefully",
            "menu options",
            "call may be recorded",
            "all of our agents",
            "your position in",
        ],
    )
}

fn menu_option(text: &str) -> bool {
    text.split_whitespace()
        .any(|word| matches!(word, "press" | "dial" | "select"))
}

// Transcription may run a menu and the next recording prompt together.
// An option *to* leave a message is not an instruction to start recording.
fn recording_after_menu(text: &str) -> bool {
    let Some((_, rest)) = ["press ", "dial ", "select "]
        .iter()
        .filter_map(|key| text.rfind(key).map(|i| (i, &text[i + key.len()..])))
        .max_by_key(|(i, _)| *i)
    else {
        return false;
    };
    any(
        rest,
        &[
            "at the tone please record your message",
            "at the beep please record your message",
            "after the tone please record your message",
            "after the beep please record your message",
        ],
    )
}

// These are post-recording prompts. In particular, "when finished,
// hang up or press pound for further options" is still a greeting.
fn review_menu(text: &str) -> bool {
    any(
        text,
        &[
            "to review re record",
            "to review rerecord",
            "to re record your message",
            "to rerecord your message",
            "to review your message press",
            "to mark your message urgent",
            "to mark your message private",
            "to send your message as is",
            "your message has been sent",
            "your message was sent",
            "to send a message to another subscriber",
        ],
    )
}

fn closed_mailbox(text: &str) -> bool {
    any(
        text,
        &[
            "mailbox is full",
            "mailbox is currently full",
            "voice mail is full",
            "voicemail is full",
            "cannot accept messages",
            "can t accept messages",
            "not accepting messages",
            "mailbox has not been set up",
            "mailbox that has not been set up",
            "mailbox is not set up",
            "voicemail has not been set up",
        ],
    )
}

struct ScreeningResult {
    started: u64,
    invited: bool,
}

fn person_unavailable(text: &str) -> bool {
    any(
        text,
        &[
            "person is not available",
            "person isn t available",
            "person is unavailable",
            "person is currently unavailable",
            "person is not currently available",
            "person is currently not available",
            "person you are calling is not available",
            "person you re calling is not available",
            "person you are calling is unavailable",
            "person you re calling is unavailable",
            "they are not available",
            "they re not available",
            "they aren t available",
        ],
    )
}

fn message_invitation(text: &str) -> bool {
    any(
        text,
        &[
            "leave an additional message",
            "leave another message",
            "record an additional message",
            "leave a message",
            "leave your message",
        ],
    )
}

fn after_signal(text: &str) -> bool {
    any(
        text,
        &[
            "after the tone",
            "after the beep",
            "at the tone",
            "at the beep",
        ],
    )
}

// A brief pause after "Thanks, [name]" or "I'm sorry" can split the
// screening announcement. Allow the rest of the sentence to catch up
// without treating a bare courtesy as proof of automation indefinitely.
fn answer_delay(text: &str) -> u64 {
    if matches!(text, "i m sorry" | "sorry")
        || ((text.starts_with("thanks ") || text.starts_with("thank you "))
            && text.split_whitespace().count() <= 5)
    {
        5000
    } else {
        1600
    }
}

fn screener_followup(text: &str) -> bool {
    matches!(
        text,
        "thank you" | "thanks" | "thanks please" | "available" | "is available"
    ) || any(
        text,
        &[
            "stay on the line",
            "try to reach",
            "try to connect",
            "please wait",
            "see if",
            "person is available",
            "let them know",
            "connecting you",
            "call screening",
            "the person you are calling",
        ],
    )
}

fn direct_reply(text: &str) -> bool {
    (text.contains("this is ") && text.ends_with(" speaking"))
        || any(
            text,
            &[
                "how can i help",
                "who is this",
                "how may i help",
                "who s calling",
                "who is speaking",
                "what can i do for you",
                "what s this about",
                "can you hear me",
                "who am i speaking",
                "how can i assist",
                "how may i assist",
                "how can we help",
                "how may we help",
            ],
        )
}
fn hold(text: &str) -> bool {
    any(
        text,
        &[
            "please hold",
            "on hold",
            "can you hold",
            "would you hold",
            "could you hold",
            "put you on hold",
            "hang on a moment",
            "give me a moment",
            "let me check",
            "let me look",
            "hold the line",
            "hold on",
            "one moment",
            "your call is important",
            "next available",
            "remain on the line",
            "representatives are",
            "estimated wait",
        ],
    )
}

fn personal_hold(text: &str) -> bool {
    any(
        text,
        &[
            "while i check",
            "can you hold",
            "would you hold",
            "could you hold",
            "let me check",
            "let me look",
            "give me a moment",
            "hang on a moment",
            "put you on hold",
        ],
    )
}

impl Listener {
    pub fn new(script: Option<&str>) -> Self {
        Self {
            script: script.map(|s| Zeroizing::new(s.to_owned())),
            ..Self::default()
        }
    }
    fn change(&mut self, next: Pickup, now: u64) {
        if self.stage != next {
            self.stage = next;
            self.since = now;
        }
    }
    pub fn disarm(&mut self, now: u64) {
        self.person = true;
        self.independent_audio_ms = 0;
        self.possible_answer_at = None;
        self.screening_result = None;
        self.script = None;
        self.last_tone = None;
        self.change(Pickup::Conversation, now);
    }
    pub fn keep_waiting(&mut self) {
        self.keep_waiting = true;
    }
    fn assistant(&mut self, now: u64, voice: bool) {
        // Don't prompt a second message if the model has already started
        // speaking after the tone, including before a queued write.
        self.last_tone = None;
        self.manual = false;
        self.last_activity = now;
        self.last_output = Some(now);
        if self.stage == Pickup::Screening {
            self.change(Pickup::Waiting, now);
        }
        if self.sent_at.is_some() && self.stage.mailbox() {
            self.output_audio |= voice;
            self.change(Pickup::LeavingMessage, now);
        }
    }
    pub fn audio(&mut self, now: u64, channel: usize, active: bool, raw: &[u8]) {
        if channel == 0 {
            if active {
                self.assistant(now, true);
                if self.sent_at.is_none()
                    && self.script.is_some()
                    && !self.mailbox_unavailable
                    && self.recording_invited
                    && matches!(self.stage, Pickup::Voicemail | Pickup::WaitingTone)
                {
                    self.independent_audio_ms += (raw.len() as u64).div_ceil(48);
                    if self.independent_audio_ms >= 1300 {
                        // The assistant started independently. Do not cue a
                        // second message or attribute this speech to our script.
                        self.output_audio = true;
                        self.script = None;
                        self.change(Pickup::LeavingMessage, now);
                    }
                }
                // Output can arrive in bursts. Allow the received 24 kHz
                // PCM16 audio to play before starting the hang-up grace.
                if self.output_audio {
                    self.playout_until = self
                        .playout_until
                        .max(now)
                        .saturating_add((raw.len() as u64).div_ceil(48));
                }
            }
            return;
        }
        if active {
            self.last_activity = now;
            self.last_tone = None;
            self.manual = false;
        }
        if self.person || self.sent_at.is_some() || self.script.is_none() {
            return;
        }
        for p in raw.chunks_exact(2) {
            if self.tone.sample(i16::from_le_bytes([p[0], p[1]]))
                && self.last_word.is_some()
                && (self.recording_invited || !self.tone.low_frequency())
            {
                self.last_tone = Some(now);
            }
        }
    }
    pub fn speech(&mut self, role: &str, delta: &str, now: u64, fragment: bool) {
        if role == "Assistant" && !delta.trim().is_empty() {
            self.assistant(now, false);
        }
        if role != "Remote" || delta.is_empty() {
            return;
        }
        let new_turn = !fragment || self.last_word.is_none_or(|t| now.saturating_sub(t) > 1600);
        if new_turn {
            self.remote.clear();
            self.turn_start = now;
        }
        self.remote.push_str(delta);
        if self.remote.len() > 768 {
            let idx = self.remote.ceil_char_boundary(self.remote.len() - 512);
            self.remote.drain(..idx);
        }
        let text = words(&self.remote);
        if text.is_empty() {
            return;
        }
        self.last_activity = now;
        self.last_word = Some(now);
        self.manual = false;
        if self.person {
            if self.stage == Pickup::Hold && new_turn && !hold(&text) {
                self.change(Pickup::Conversation, now);
            } else if hold(&text) {
                self.change(Pickup::Hold, now);
            }
            return;
        }
        if self.stage == Pickup::MailboxMenu {
            return;
        }
        if review_menu(&text)
            && !any(
                &text,
                &[
                    "when you have finished",
                    "when finished recording",
                    "after you record",
                ],
            )
        {
            self.script = None;
            self.last_tone = None;
            self.change(Pickup::MailboxMenu, now);
            return;
        }
        if self.stage.mailbox()
            && (new_turn || self.turn_start > self.since)
            && (direct_reply(&text)
                || personal_hold(&text)
                || matches!(text.as_str(), "hello" | "hello there" | "yes hello"))
        {
            self.disarm(now);
            return;
        }
        if closed_mailbox(&text) {
            self.mailbox_unavailable = true;
            self.last_tone = None;
            self.change(Pickup::Voicemail, now);
            return;
        }
        let menu = menu_option(&text) && !recording_after_menu(&text);
        let prompt = !menu && recording_prompt(&text);
        if self.stage.mailbox() {
            if self.sent_at.is_none()
                && !self.mailbox_unavailable
                && !prompt
                && (hold(&text)
                    || (menu
                        && any(
                            &text,
                            &[
                                "to leave a message",
                                "to leave your message",
                                "to record a message",
                            ],
                        )))
            {
                self.recording_invited = false;
                self.independent_audio_ms = 0;
                self.last_tone = None;
                self.change(Pickup::PhoneMenu, now);
                return;
            }
            self.recording_invited |= prompt;
            if new_turn {
                self.last_tone = None;
            }
            return;
        }
        if direct_reply(&text)
            || (self.stage == Pickup::PhoneMenu
                && matches!(text.as_str(), "hello" | "yes hello" | "hello there"))
        {
            self.disarm(now);
            return;
        }
        if hold(&text)
            && (matches!(self.stage, Pickup::Screening | Pickup::Waiting) || personal_hold(&text))
        {
            self.disarm(now);
            self.change(Pickup::Hold, now);
            return;
        }
        if menu || hold(&text) || business_greeting(&text) {
            self.screening_result = None;
            self.possible_answer_at = None;
            self.last_tone = None;
            self.change(Pickup::PhoneMenu, now);
            if menu {
                return;
            }
        }
        if screening(&text) && self.stage != Pickup::PhoneMenu {
            self.possible_answer_at = None;
            self.screening_result = None;
            self.last_tone = None;
            if self.stage != Pickup::Waiting {
                self.change(Pickup::Screening, now);
            }
            return;
        }
        // iPhone Call Screening first asks for a name and reason. Its
        // later "additional message" invitation opens a different recording.
        // Neither a failed pickup nor the name-recording beep authorizes it.
        if self
            .screening_result
            .as_ref()
            .is_some_and(|s| now.saturating_sub(s.started) > 15_000)
        {
            self.screening_result = None;
        }
        let declined = person_unavailable(&text);
        let invited = message_invitation(&text);
        if declined && (matches!(self.stage, Pickup::Screening | Pickup::Waiting) || invited) {
            self.screening_result.get_or_insert(ScreeningResult {
                started: now,
                invited: false,
            });
        }
        let screened_mailbox = self.screening_result.as_mut().is_some_and(|result| {
            result.invited |= invited;
            result.invited && after_signal(&text)
        });
        if screened_mailbox || prompt || mailbox_announcement(&text) {
            self.recording_invited = screened_mailbox || prompt;
            self.screening_result = None;
            self.possible_answer_at = None;
            self.last_tone = self.last_tone.filter(|&t| t >= self.turn_start);
            self.change(Pickup::Voicemail, now);
            return;
        }
        // "Hi, this is ... please leave a message" often arrives as many
        // deltas. Don't treat the first word of that greeting as a pickup.
        if matches!(self.stage, Pickup::Screening | Pickup::Waiting) {
            let followup = screener_followup(&text)
                || (self.screening_result.is_some() && (declined || invited));
            self.possible_answer_at = (!followup).then(|| now.saturating_add(answer_delay(&text)));
        }
    }

    fn remaining(&self, now: u64, timeout: u32) -> Option<u32> {
        if timeout == 0
            || self.keep_waiting
            || !matches!(self.stage, Pickup::Screening | Pickup::Waiting)
        {
            return None;
        }
        Some(timeout.saturating_sub((now.saturating_sub(self.last_activity) / 1000) as u32))
    }

    fn begin_message(&mut self, now: u64) -> bool {
        if !matches!(self.stage, Pickup::Voicemail | Pickup::WaitingTone)
            || self.mailbox_unavailable
            || self.script.is_none()
            || self.last_tone.is_none_or(|t| now.saturating_sub(t) > 2500)
            || self
                .last_output
                .is_some_and(|t| now.saturating_sub(t) < 500)
        {
            return false;
        }
        self.change(Pickup::SendingMessage, now);
        true
    }

    // Manual confirmation substitutes only for the missing beep. The
    // recording prompt, approved text, quiet line and all other gates remain.
    fn manual_ready(&self, now: u64) -> bool {
        self.stage == Pickup::WaitingTone
            && !self.person
            && self.recording_invited
            && !self.mailbox_unavailable
            && self.sent_at.is_none()
            && self.script.is_some()
            && self
                .last_tone
                .is_none_or(|tone| now.saturating_sub(tone) > 2500)
            && now.saturating_sub(self.last_activity) >= 650
            && now.saturating_sub(self.since) < 60_000
            && now.saturating_sub(self.last_activity) < 20_000
    }

    // The detector has already heard the tail of the beep. When it ends
    // in a separate quiet packet, send on that same WebSocket turn, before
    // spontaneous model speech can take the floor. For mixed packets and
    // delayed transcripts the watchdog still applies the longer quiet check.
    pub fn on_tone_end(&mut self, now: u64) -> bool {
        self.last_tone == Some(now)
            && self.last_activity < now
            && self.last_word.is_some_and(|t| now.saturating_sub(t) >= 200)
            && self.begin_message(now)
    }

    fn tick(&mut self, now: u64, timeout: u32) -> Action {
        let quiet = now.saturating_sub(self.last_activity);
        let age = now.saturating_sub(self.since);
        let pause = self.last_word.map(|t| now.saturating_sub(t)).unwrap_or(0);
        if self.stage == Pickup::Unknown
            && self.last_word.is_some()
            && pause >= 1600
            && (self.last_output.is_some()
                || (pause >= 5000
                    && matches!(
                        words(&self.remote).as_str(),
                        "hello" | "hi" | "hello there" | "yes hello"
                    )))
        {
            // Silence after a one-way announcement isn't a conversation.
            // A real exchange or a direct pickup permanently disarms the script.
            self.disarm(now);
        }
        if self.stage == Pickup::Screening && quiet >= 10_000 {
            self.change(Pickup::Waiting, now);
        }
        if self.possible_answer_at.is_some_and(|t| now >= t)
            && matches!(self.stage, Pickup::Screening | Pickup::Waiting)
        {
            self.disarm(now);
        }
        if self.remaining(now, timeout) == Some(0) {
            return Action::End("No answer after screening");
        }
        if self.stage == Pickup::Voicemail && age >= 500 {
            if self.mailbox_unavailable {
                return Action::End("Mailbox unavailable · No message requested");
            }
            if self.script.is_none() {
                return Action::End("Voicemail detected · No message requested");
            }
            if pause >= 550 || self.last_tone.is_some_and(|t| t >= self.since) {
                self.change(Pickup::WaitingTone, now);
            }
        }
        if self.stage == Pickup::WaitingTone {
            // A prompt can be transcribed just after the beep. Allow for
            // that lag, never for an old tone from screening or a menu.
            if quiet >= 200 && self.begin_message(now) {
                return Action::RequestMessage;
            }
            if quiet >= 20_000 || age >= 60_000 {
                return Action::End("No voicemail tone detected");
            }
        }
        if self.stage == Pickup::SendingMessage && age >= 12_000 {
            return Action::End("Voicemail speech unconfirmed · No retry");
        }
        let grace = if self.sent_at.is_some() { 3500 } else { 8000 };
        if self.stage == Pickup::LeavingMessage
            && now.saturating_sub(self.playout_until.max(self.last_output.unwrap_or(now))) >= grace
        {
            return Action::End(if self.output_audio {
                "Voicemail attempted · Delivery unconfirmed"
            } else {
                "Voicemail audio unconfirmed · No retry"
            });
        }
        Action::Wait
    }

    // Consume once, just before writing the command. Even a rejected or
    // ambiguous WebSocket write must never lead to a second message.
    pub fn take_script(&mut self, now: u64) -> Option<Zeroizing<String>> {
        if self.stage != Pickup::SendingMessage || self.sent_at.is_some() {
            return None;
        }
        // A control may have waited behind a sideband write. Recheck the
        // evidence at dispatch so new speech or a stale tone cancels it.
        let stale = if self.manual {
            now.saturating_sub(self.since) > 1000
        } else {
            self.last_tone
                .is_none_or(|tone| now.saturating_sub(tone) > 2500)
        };
        if stale || self.last_activity > self.since || self.mailbox_unavailable {
            self.disarm(now);
            return None;
        }
        let message = self.script.take()?;
        self.sent_at = Some(now);
        Some(message)
    }

    pub fn simulated_beep(&mut self, now: u64) {
        self.last_tone = Some(now)
    }
}

impl Call {
    pub fn can_send_voicemail(&self) -> bool {
        let row = &self.view.row;
        row.phase == Phase::Connected && !row.transfer && self.listener.manual_ready(row.elapsed)
    }

    pub fn request_voicemail(&mut self) -> crate::domain::Result<()> {
        if !self.can_send_voicemail() {
            return Err("The mailbox is not ready or the message was already requested.".into());
        }
        // The engine lock serializes the operator click, automatic tone
        // detection and queue consumer. Only the native script can be used.
        self.controls
            .try_send(Control::Voicemail)
            .map_err(|_| "Voicemail control unavailable.")?;
        self.listener.manual = true;
        self.listener
            .change(Pickup::SendingMessage, self.view.row.elapsed);
        self.view.row.pickup = self.listener.stage;
        Ok(())
    }

    pub fn finish_voicemail(&mut self, reviewed: Option<&str>) {
        let row = &mut self.view.row;
        if !row.live || (!row.pickup.mailbox() && self.listener.sent_at.is_none()) {
            return;
        }
        row.speech_after_prompt = reviewed.is_some()
            && self.listener.sent_at.is_none()
            && self.listener.independent_audio_ms >= 1300;
        row.voicemail_status = Some(match reviewed {
            None => VoicemailStatus::Disabled,
            Some(_) if row.speech_after_prompt => VoicemailStatus::Unverified,
            Some(_) if self.listener.sent_at.is_none() => VoicemailStatus::NotSent,
            Some(_) if !self.listener.output_audio || row.voicemail_line.is_none() => {
                VoicemailStatus::Unverified
            }
            Some(script) => {
                let spoken = self
                    .view
                    .lines
                    .iter()
                    .skip(row.voicemail_line.unwrap())
                    .take_while(|line| line.role != "Remote")
                    .filter(|line| line.role == "Assistant")
                    .map(|line| line.text.as_str())
                    .collect::<Vec<_>>()
                    .join(" ");
                let observed = words(&spoken);
                let expected = words(script);
                // Tolerate punctuation, ASR spelling and spoken digits.
                // Filler or just the introduction is never a complete attempt.
                let mut heard = observed.split_whitespace();
                let mut matched = 0;
                let mut ending_matched = false;
                for word in expected.split_whitespace() {
                    let mut probe = heard.clone();
                    ending_matched = probe.any(|w| w == word);
                    if ending_matched {
                        heard = probe;
                        matched += 1;
                    }
                }
                if !ending_matched
                    || matched * 5 < expected.split_whitespace().count() * 4
                    || self.listener.playout_until > row.elapsed.saturating_add(500)
                {
                    VoicemailStatus::Incomplete
                } else {
                    VoicemailStatus::Attempted
                }
            }
        });
    }

    pub fn person_answered(&mut self) -> crate::domain::Result<()> {
        if self.view.row.phase != Phase::Connected
            || !matches!(
                self.listener.stage,
                Pickup::Waiting
                    | Pickup::Screening
                    | Pickup::Voicemail
                    | Pickup::WaitingTone
                    | Pickup::PhoneMenu
            )
        {
            return Err("The pickup state changed. Check the transcript.".into());
        }
        self.listener.disarm(self.view.row.elapsed);
        self.view.row.pickup = self.listener.stage;
        self.view.screening_remaining = None;
        Ok(())
    }

    pub fn check_pickup(&mut self) {
        if self.view.row.phase != Phase::Connected {
            return;
        }
        let now = self.view.row.elapsed;
        let seconds = self.config.screening_seconds;
        match self.listener.tick(now, seconds) {
            Action::Wait => (),
            Action::End(reason) => self.end(reason),
            Action::RequestMessage => {
                if self.controls.try_send(Control::Voicemail).is_err() {
                    self.end("Voicemail instruction unavailable");
                }
            }
        }
        self.view.row.pickup = self.listener.stage;
        self.view.screening_remaining = self.listener.remaining(now, seconds);
    }
}
