//! A mobile handoff is bound to a single reviewed call. Speech and sideband
//! data can never supply a telephone number or expand the operator's grant.
use super::{number, profile::Profile, Call, Control, Draft, Phase, Result, Settings};
use serde::{Deserialize, Serialize};

const WARM: &str = "I totally understand, that’s super valid.";
pub const CALLBACK: &str = "The operator chose a callback. No further transfer. If still speaking with the intended live recipient, ask warmly if they could call the person you represent on the personal number they have on file. If they require an incoming call from that phone, ask for the best number and extension instead. Never promise contact or read out a number unless the intended recipient requests an approved Phone number.";
pub const REJECTED: &str = "The transfer request was refused. Do not try again. If the intended recipient is still on the line, say naturally that you couldn't connect the call and ask if they could call the person you represent at the number on file. Follow the original personal verification and privacy instructions.";
pub const WAITING: &str = "The transfer request is with the carrier. Stay quiet while it connects. Do not announce success, repeat the request or hang up. If the original live recipient comes back and says it did not work, offer the callback on file. If the outcome is unclear, say you cannot confirm it. Never disclose private details to a new voice or machine.";
pub const UNKNOWN: &str = "The transfer outcome is unknown. Do not retry, claim success or failure, or hang up. If the original intended recipient comes back, ask if they could call the person you represent at the number on file. Do not share details with a new voice or machine.";

#[derive(Clone, Copy, PartialEq, Eq, Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    #[default]
    Ready,
    Checking,
    NeedsReview,
    Sending,
    Submitted,
    Rejected,
    Unknown,
}
// A compact, non-identifying receipt for the call history. An old history
// entry may have only the legacy transfer flag.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TransferResult {
    Submitted,
    Rejected,
    Unknown,
}
#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Handoff {
    pub suffix: Option<String>,
    pub unavailable: String,
    pub automatic: bool,
    pub stage: Stage,
    pub offer: String,
    pub callback: String,
    pub direct: String,
    // The backend's settings are immutable for the entire call. Keep only the
    // slot, never a second copy of the saved number in the view or history.
    #[serde(skip)]
    slot: Option<usize>,
}

impl Handoff {
    pub fn new(saved: &Profile, draft: &Draft, config: &Settings) -> Self {
        let phone = &saved.details.phone;
        let owner = saved.identity.owner.split_whitespace().next();
        let who = owner.unwrap_or("the person I’m calling for");
        let mut result = Self {
            offer: format!("{WARM} Would it work if I connected you with {who} now?"),
            callback: format!("Would you mind calling {who} at the number you have on file?"),
            direct: format!(
                "{WARM} Is there a direct number or extension {who} can use to reach you?"
            ),
            ..Default::default()
        };
        result.unavailable = if !draft.live {
            "This is a simulation."
        } else if owner.is_none() || phone.len() < 8 || number(phone).as_ref() != Ok(phone) {
            "Save a name and personal phone in Profile to enable handoff."
        } else if phone == &draft.destination {
            "You’re already calling your saved phone. Choose another destination to hand off to yourself."
        } else if phone == &config.caller {
            "Use a personal phone different from your outbound caller ID."
        } else if config.allow(phone).is_err() {
            "Add your saved personal phone to the allowlist in Settings to enable handoff."
        } else {
            result.slot = config.allowlist.iter().position(|n| n == phone);
            result.suffix = Some(phone[phone.len() - 4..].into());
            ""
        }.into();
        result
    }
    pub fn rules(&self) -> String {
        format!(
            r#"

When the intended person needs to speak directly with the person you represent
Stop giving facts and respect their verification process. Never argue, cite laws, claim a release exists or use an emergency contact, caller ID or accurate facts as proof of authority. If they ask about a release, ask once whether they can check for written permission on file. Accept their decision.
If they require a call FROM the personal phone, a matching caller ID, or a specific channel, skip transfer and respect that requirement. For example: “{}” Ask for a good time if useful.
If a direct conversation is needed and no transfer is available or they prefer a callback, respond warmly: “{WARM} {}” If they cannot call out, ask how best to reach them. Never offer the assistant’s outbound number. Only give an explicitly approved personal Phone number if requested by the intended live recipient. Never promise you've contacted anyone. Never transfer a screener, voicemail, automated system or new person."#,
            self.direct, self.callback
        )
    }
    pub fn routing_rules(&self) -> String {
        if self.automatic {
            format!(
                r#"
For this call the operator approved ONE handoff to their own saved phone. Prefer this over a callback only if the intended live recipient needs to speak with them directly and will accept a transfer. Ask exactly: “{}” Then stop and wait. Only after an unambiguous yes to that question, immediately delegate the handoff to the client once, without supplying a number. No other actions can be delegated. Stay quiet while the operator's system connects the call. Never announce success. If declined, uncertain, or they require an incoming call from the personal number, do not delegate. Follow the callback or direct-call guidance. If the original recipient returns saying the transfer failed, briefly say “Sorry, I couldn’t get the call through. {}” Never retry."#,
                self.offer, self.callback
            )
        } else {
            "\nNo automatic handoff is authorized. Do not offer or initiate a transfer. If direct verification is required, use the callback or direct-call guidance unless the operator specifically instructs otherwise.".into()
        }
    }
    pub fn verify(&mut self, auto: bool, saved: &Profile, config: &Settings) -> Result<()> {
        match self.slot.and_then(|i| config.allowlist.get(i)) {
            Some(phone) if phone != &saved.details.phone => {
                return Err("The saved phone changed. Review again.".into())
            }
            None if auto => return Err("No eligible personal phone for this handoff.".into()),
            _ => {}
        }
        self.automatic = auto;
        Ok(())
    }
    pub fn blocks_details(&self) -> bool {
        matches!(
            self.stage,
            Stage::Sending | Stage::Submitted | Stage::Unknown
        )
    }
    pub fn available(&self) -> bool {
        matches!(
            self.stage,
            Stage::Ready | Stage::Checking | Stage::NeedsReview
        )
    }
}

#[derive(Default)]
pub struct Gate {
    offer_at: Option<u64>,
    reply_at: Option<u64>,
    last_speech: u64,
    pending: Option<Pending>,
}
struct Pending {
    id: String,
    started: u64,
    offset: u64,
}
fn words(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}
fn yes(text: &str) -> bool {
    if text.len() > 80 {
        return false;
    }
    matches!(
        words(text).as_str(),
        "yes"
            | "yes please"
            | "yes that works"
            | "yes that would work"
            | "yes that s fine"
            | "yes go ahead"
            | "yes please do"
            | "sure"
            | "sure please"
            | "sure go ahead"
            | "sure that works"
            | "yeah"
            | "yeah please"
            | "yeah that works"
            | "yeah go ahead"
            | "please do"
            | "go ahead"
            | "that works"
            | "that would be great"
            | "absolutely"
            | "please connect me"
            | "yes connect me"
            | "okay go ahead"
    )
}

// Conservative vetoes for a transfer. This cannot verify who answered.
// If the request doesn't clearly concern speaking directly, ask the operator.
fn direct_request(text: &str) -> bool {
    let request = words(text);
    let direct = [
        "speak",
        "talk",
        "on the line",
        "on the phone",
        "put through",
        "the patient",
        "himself",
        "herself",
        "themself",
        "put him on",
        "put her on",
        "put them on",
        "hear from",
        "verify",
        "confirm",
        "personally",
        "directly",
        "the account holder",
    ];
    let incompatible = [
        "caller id",
        "calling from",
        "call from",
        "calls from",
        "call us from",
        "call back",
        "call us back",
        "incoming call",
        "from the number",
        "from his",
        "from her",
        "from their",
        "personal number",
        "own number",
        "must originate",
        "number on file",
        "number we have",
        "registered phone",
        "calling number",
        "cannot accept",
        "cannot transfer",
        "can t transfer",
        "don t accept",
        "not accept",
        "no transfer",
        "can t accept",
        "do not transfer",
        "don t transfer",
        "voicemail",
        "leave a message",
        "after the tone",
        "record your",
        "press one",
        "press 1",
    ];
    direct.iter().any(|s| request.contains(s)) && !incompatible.iter().any(|s| request.contains(s))
}

impl Call {
    fn saved_target(&self) -> Result<String> {
        self.view
            .handoff
            .slot
            .and_then(|i| self.config.allowlist.get(i))
            .cloned()
            .ok_or_else(|| "No reviewed personal phone.".into())
    }
    pub fn queue_transfer(&mut self, other: Option<&str>) -> Result<()> {
        if self.listener.stage.automated() {
            return Err("Wait for the recipient before transferring.".into());
        }
        let row = &self.view.row;
        if row.phase != Phase::Connected || row.transfer || !self.view.handoff.available() {
            return Err("A connected call with no prior transfer is required.".into());
        }
        let target = match other {
            Some(raw) => number(raw)?,
            None if row.live => self.saved_target()?,
            None => return Err("Choose a simulated transfer destination.".into()),
        };
        if target == row.destination || target == self.config.caller {
            return Err("Choose a destination other than the current number and caller ID.".into());
        }
        if row.live {
            self.config.allow(&target)?;
        }
        self.controls
            .try_send(Control::Transfer(target))
            .map_err(|_| "Transfer control unavailable. Check the call state.".to_owned())?;
        self.listener.disarm(row.elapsed);
        self.view.handoff.stage = Stage::Sending;
        if row.live {
            self.view.row.transfer_result = Some(TransferResult::Unknown);
            // The recording approval only covers the original conversation.
            self.view.capturing = false;
        }
        self.gate.pending = None;
        self.view.notice = "Sending one transfer request…".into();
        Ok(())
    }
    pub fn request_callback(&mut self) -> Result<()> {
        if self.listener.stage.automated()
            || !self.view.row.live
            || self.view.row.phase != Phase::Connected
            || self.view.handoff.stage == Stage::Sending
        {
            return Err("Wait for a connected call with no transfer being sent.".into());
        }
        self.controls
            .try_send(Control::Callback)
            .map_err(|_| "Callback instruction unavailable.".to_owned())?;
        self.gate.pending = None;
        self.view.handoff.automatic = false;
        if self.view.handoff.available() {
            self.view.handoff.stage = Stage::Ready;
        }
        self.view.notice = "Asking the assistant to offer a callback…".into();
        Ok(())
    }
    fn offer_matches(&self, text: &str) -> bool {
        if text.len() > 512 {
            return false;
        }
        let offer = &self.view.handoff.offer;
        let text = words(text);
        text == words(offer) || text == words(offer.trim_start_matches(WARM))
    }
    fn recent_dialogue(&self) -> impl Iterator<Item = &super::Line> {
        self.view
            .lines
            .iter()
            .rev()
            .filter(|line| line.role != "Context")
    }
    pub(super) fn observe_handoff(&mut self, role: &str) {
        if !self.view.handoff.automatic || !self.view.handoff.available() {
            return;
        }
        self.gate.last_speech = self.view.row.elapsed;
        if role == "Remote" {
            self.gate.reply_at = self
                .gate
                .offer_at
                .and_then(|_| self.recent_dialogue().next())
                .filter(|l| yes(&l.text))
                .map(|_| self.view.row.elapsed);
            return;
        }
        self.gate.offer_at = None;
        self.gate.reply_at = None;
        if role == "Assistant"
            && self
                .recent_dialogue()
                .next()
                .is_some_and(|l| self.offer_matches(&l.text))
        {
            let pair = {
                let mut lines = self.recent_dialogue();
                (lines.next(), lines.next())
            };
            if matches!(pair, (Some(offer),Some(request)) if
                request.role == "Remote" && offer.ms >= request.ms &&
                offer.ms.saturating_sub(request.ms) <= 30_000 && direct_request(&request.text))
            {
                self.gate.offer_at = Some(self.view.row.elapsed);
            } else if self.view.handoff.stage == Stage::Ready {
                self.view.handoff.stage = Stage::NeedsReview;
                self.view.notice = "Check whether the recipient can accept a transfer.".into();
            }
        }
    }
    pub(super) fn check_missing_delegation(&mut self) {
        if self.view.row.phase == Phase::Connected
            && self.view.handoff.automatic
            && self.view.handoff.stage == Stage::Ready
            && self
                .gate
                .reply_at
                .is_some_and(|t| self.view.row.elapsed.saturating_sub(t) > 5000)
        {
            self.view.handoff.stage = Stage::NeedsReview;
            self.view.notice =
                "No handoff request received. Confirm manually if they still want to connect."
                    .into();
        }
    }
    // Delegation events have no function arguments. Require a current client
    // delegation AND the reviewed spoken offer followed by an isolated yes.
    pub fn check_delegation(&mut self, id: &str, offset: u64) -> bool {
        let now = self.view.row.elapsed;
        if self.listener.stage.automated()
            || !self.view.row.live
            || self.view.row.phase != Phase::Connected
            || !self.view.handoff.automatic
            || self.view.handoff.stage != Stage::Ready
            || id.is_empty()
            || self
                .gate
                .offer_at
                .is_none_or(|at| now.saturating_sub(at) > 20_000)
        {
            return false;
        }
        self.gate.pending = Some(Pending {
            id: id.into(),
            started: now,
            offset,
        });
        self.view.handoff.stage = Stage::Checking;
        true
    }
    // Wait for trailing transcript deltas, e.g. "yes ... but he must call us".
    // An unclear response requires the operator. No fallback guesses a number.
    pub fn poll_handoff(&mut self) -> Option<(String, bool)> {
        let p = self.gate.pending.as_ref()?;
        let now = self.view.row.elapsed;
        let age = now.saturating_sub(p.started);
        if age < 1700
            || (age < 5000
                && (now.saturating_sub(self.gate.last_speech) < 1300
                    || self
                        .recent_dialogue()
                        .next()
                        .is_none_or(|l| l.role != "Remote")))
        {
            return None;
        }
        let p = self.gate.pending.take()?;
        let pair = {
            let mut lines = self.recent_dialogue();
            (lines.next(), lines.next())
        };
        let approved = age < 5000
            && self.view.row.phase == Phase::Connected
            && self.view.handoff.automatic
            && self.view.handoff.stage == Stage::Checking
            && self
                .gate
                .offer_at
                .is_some_and(|at| now.saturating_sub(at) < 25_000)
            && self.last_end.abs_diff(p.offset) <= 6000
            && matches!(pair, (Some(reply),Some(offer)) if
                offer.role == "Assistant" && reply.role == "Remote" && reply.ms >= offer.ms &&
                self.offer_matches(&offer.text) && yes(&reply.text));
        if approved && self.queue_transfer(None).is_ok() {
            return Some((p.id, true));
        }
        self.view.handoff.stage = Stage::NeedsReview;
        self.view.notice =
            "Handoff paused. Check the reply before transferring or offering a callback.".into();
        Some((p.id, false))
    }
}
