import topics from "./voicemail-topics.json";
import {
  introduction,
  phone,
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

// Old histories didn't distinguish review-menu dialogue from a human.
// Only infer an unverified outcome from a clear recording prompt + IVR.
export function hasReviewMenu(lines: Line[]) {
  const remote = lines
    .filter((l) => l.role === "Remote")
    .map((l) => l.text)
    .join(" ");
  return (
    /(?:record|leave) (?:a|your) message/i.test(remote) &&
    /to review,? re-?record|mark your message (?:private|urgent)|send your message as is|your message has been sent/i.test(
      remote,
    )
  );
}

export function voicemailReport(
  row: Pick<Row, "live" | "voicemailStatus" | "pickup">,
  lines: Line[],
) {
  if (!row.live) return;
  const result =
    row.voicemailStatus ?? (hasReviewMenu(lines) ? "unverified" : undefined);
  switch (result) {
    case "notSent":
      return {
        warning: true,
        title: "Voicemail not sent",
        detail:
          "Switchboard never requested the prepared message. Contact the recipient directly.",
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
