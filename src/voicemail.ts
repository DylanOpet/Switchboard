import topics from "./voicemail-topics.json";
import {
  introduction,
  phone,
  time,
  type Draft,
  type Identity,
  type Pickup,
  type Row,
  type Line,
} from "./model";

export const messageLimit = 1200;

// Only split an unambiguous pair in the composer. The second paragraph
// becomes an editable custom message, never part of the live prompt.
export function splitObjective(value: string) {
  const parts = value.trim().split(/\r?\n(?:[ \t]*\r?\n)+/);
  if (parts.length !== 2) return null;
  return { objective: parts[0].trim(), message: parts[1].trim() };
}

// Only an explicit public topic or a canned phrase can cross this boundary.
// The native review re-creates and binds the final wording to its own token.
export function suggestedBody(draft: Pick<Draft, "objective" | "topic">) {
  const topic = draft.topic
    .trim()
    .replace(/[.!?]+$/, "")
    .trim();
  if (topic) return "I’m calling about " + topic + ".";
  const words =
    " " + draft.objective.replace(/[^a-zA-Z0-9]+/g, " ").toLowerCase() + " ";
  return (
    (topics as [string[], string][]).find(([keys]) =>
      keys.some((key) => words.includes(" " + key + " ")),
    )?.[1] ?? "I’m following up on a request."
  );
}

export function voicemailPreview(draft: Draft, identity: Identity) {
  const { mode, message, callback } = draft.voicemail;
  if (mode === "none") return null;
  const body =
    mode === "custom"
      ? message.trim().replace(/\s+/g, " ")
      : suggestedBody(draft);
  if (!body) return "";
  return (
    introduction(identity) +
    (draft.record && !draft.omitRecordingNotice
      ? " This call is being recorded."
      : "") +
    " " +
    body +
    (/[.!?…]$/.test(body) ? "" : ".") +
    (callback ? " Please call back at " + phone(callback) + "." : "") +
    (mode === "suggested" || callback ? " Thank you." : "")
  );
}

export const pickupLabels: Record<Pickup, string> = {
  unknown: "Connected",
  screening: "Call screening",
  waiting: "Waiting for recipient",
  conversation: "In conversation",
  hold: "On hold",
  phoneMenu: "Automated greeting",
  voicemail: "Voicemail greeting",
  waitingTone: "Waiting for tone",
  sendingMessage: "Preparing message",
  leavingMessage: "Leaving message",
  mailboxMenu: "Voicemail menu",
};
export const isScreening = (p?: Pickup) => p === "screening" || p === "waiting";
export const isMailbox = (p?: Pickup) =>
  p === "voicemail" ||
  p === "waitingTone" ||
  p === "sendingMessage" ||
  p === "leavingMessage" ||
  p === "mailboxMenu";

export const isAutomated = (p?: Pickup) =>
  isMailbox(p) || isScreening(p) || p === "phoneMenu";

const invitation = /(?:record|leave) (?:a|your|an additional) message/i;
const reviewMenu =
  /to review,? re[- ]?record|to review your message|mark your message (?:private|urgent)|send your message as is|your message has been sent/i;

export function hasReviewMenu(lines: Line[]) {
  const remote = lines
    .filter((l) => l.role === "Remote")
    .map((l) => l.text)
    .join(" ");
  return invitation.test(remote) && reviewMenu.test(remote);
}

// The initial screening introduction and anything said to the review menu
// are outside the recording window. Older records may lack voicemailLine.
type MailRow = Pick<
  Row,
  "live" | "voicemailStatus" | "pickup" | "voicemailLine" | "speechAfterPrompt"
>;
export function messageLine(row: MailRow, lines: Line[]) {
  if (
    row.voicemailLine !== undefined &&
    lines[row.voicemailLine]?.role === "Assistant"
  )
    return row.voicemailLine;
  if (!isMailbox(row.pickup) && !hasReviewMenu(lines)) return;
  let invited = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.role === "Remote") {
      if (reviewMenu.test(line.text)) break;
      invited ||= invitation.test(line.text);
    } else if (
      line.role === "Assistant" &&
      invited &&
      line.text.trim().split(/\s+/).length >= 6 &&
      !/\b(?:wait(?:ing)? silently|stay(?:ing)? quiet|wait for (?:a|the) (?:beep|tone))\b/i.test(
        line.text,
      )
    ) {
      return i;
    }
  }
}

export function voicemailReport(
  row: MailRow,
  lines: Line[],
  speech?: { startMs: number; toneMs: number } | null,
) {
  if (!row.live) return;
  const reviewed = row.pickup === "mailboxMenu" || hasReviewMenu(lines);
  const result = row.voicemailStatus ?? (reviewed ? "unverified" : undefined);
  // In 0.6.4 "notSent" meant no explicit control was dispatched. The
  // model may already have spoken. Never infer delivery from a control or IVR.
  if (
    result !== "incomplete" &&
    result !== "disabled" &&
    (speech ||
      row.speechAfterPrompt ||
      (reviewed && messageLine(row, lines) !== undefined))
  ) {
    const early = speech && speech.startMs < speech.toneMs - 200;
    return {
      warning: false,
      title: "Voicemail attempted",
      detail:
        (early
          ? "The assistant started before the " +
            time(speech.toneMs) +
            " beep. The opening may be clipped."
          : speech
            ? "The assistant spoke after the " + time(speech.toneMs) + " beep."
            : "The assistant spoke after the voicemail greeting.") +
        (reviewed ? " The mailbox offered a review." : "") +
        " Delivery is unconfirmed.",
    };
  }
  switch (result) {
    case "notSent":
      return {
        warning: true,
        title: lines.length ? "No voicemail detected" : "Voicemail unverified",
        detail:
          "Switchboard couldn’t verify a spoken message. Check any available recording.",
      };
    case "incomplete":
      return {
        warning: true,
        title: "Voicemail may be incomplete",
        detail:
          "The audio or transcript suggests part of your message was missed. Check with the recipient.",
      };
    case "unverified":
      return {
        warning: true,
        title: "Voicemail unverified",
        detail:
          "There’s no reliable evidence that the full message was spoken. Check with the recipient.",
      };
    case "attempted":
      return {
        warning: false,
        title: "Voicemail attempted",
        detail:
          "The audio and transcript suggest the assistant spoke your message. Delivery is unconfirmed.",
      };
    case "disabled":
      return {
        warning: false,
        title: "Voicemail off",
        detail: "You chose to hang up without leaving a message.",
      };
  }
}
