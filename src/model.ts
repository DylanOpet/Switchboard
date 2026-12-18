import { invoke, isTauri } from "@tauri-apps/api/core";

export type Config = {
  host: string;
  caller: string;
  verified: boolean;
  allowlist: string[];
  allowlistNames?: Record<string, string>;
  seconds: number;
  screeningSeconds?: number;
  budget: number;
  carrierRate: number;
};
export const defaults: Config = {
  host: "sip.telnyx.com",
  caller: "",
  verified: false,
  allowlist: [],
  allowlistNames: {},
  seconds: 300,
  screeningSeconds: 90,
  budget: 1,
  carrierRate: 0,
};
export const voices = [
  "Marin",
  "Cedar",
  "Alloy",
  "Ash",
  "Coral",
  "Sage",
  "Verse",
  "Halo",
  "Willow",
  "Meridian",
  "Gleam",
  "Pearl",
  "Quartz",
  "Ripple",
  "Stone",
  "Vesper",
  "Delta",
  "Cinder",
] as const;
export const fieldLabels = {
  fullName: "Full name",
  birthDate: "Date of birth",
  phone: "Phone number",
  email: "Email address",
  address: "Mailing address",
} as const;
export type DetailField = keyof typeof fieldLabels;
export type PrivateDetails = Record<DetailField, string>;
export type Identity = {
  assistant: string;
  owner: string;
  pronunciation: string;
  neutral: boolean;
};
export type ProfileSummary = {
  identity: Identity;
  available: DetailField[];
  revision: string;
};
export const defaultProfile: ProfileSummary = {
  identity: {
    assistant: "Avery",
    owner: "",
    pronunciation: "",
    neutral: false,
  },
  available: [],
  revision: "",
};
export function introduction(identity: Identity, subject = "") {
  const owner = identity.owner.trim();
  const topic = subject
    .trim()
    .replace(/[.!?]+$/, "")
    .trim();
  const name = identity.assistant.trim() || "…";
  if (identity.neutral && owner)
    return (
      `Hi, this is ${name}, ${owner}’s assistant.` +
      (topic ? ` I’m calling about ${topic}.` : "")
    );
  return (
    `Hi, I’m ${name}, ${owner ? owner + "’s" : "an"} AI assistant.` +
    (topic ? ` I’m calling about ${topic}.` : "")
  );
}
export type VoicemailPlan = {
  mode: "suggested" | "custom" | "none";
  message: string;
  callback: string;
};
export type Draft = {
  live: boolean;
  destination: string;
  objective: string;
  topic: string;
  voice: string;
  record: boolean;
  omitRecordingNotice: boolean;
  voicemail: VoicemailPlan;
};
export function initial(live = false): Draft {
  return {
    live,
    destination: live ? "" : "+1 (415) 555-0142",
    voice: "marin",
    topic: "",
    objective: live
      ? ""
      : "Call Northside Auto and ask if they have an opening for an oil change this Friday afternoon.",
    record: false,
    omitRecordingNotice: false,
    voicemail: { mode: "suggested", message: "", callback: "" },
  };
}
export type Rehearsal =
  | "conversation"
  | "screening"
  | "screeningTimeout"
  | "voicemail"
  | "appointment"
  | "billing"
  | "support"
  | "inquiry"
  | "answered"
  | "unavailable"
  | "requiresCallerId";
export type Handoff = {
  suffix: string | null;
  unavailable: string;
  automatic: boolean;
  stage:
    | "ready"
    | "checking"
    | "needsReview"
    | "sending"
    | "submitted"
    | "rejected"
    | "unknown";
  offer: string;
  callback: string;
  direct: string;
};
export type Review = {
  token: string;
  draft: Draft;
  config: Config;
  greeting: string;
  intro: string;
  voicemailPreview: string | null;
  profile: ProfileSummary;
  rules: string;
  expires: number;
  handoff?: Handoff;
};
export type Phase =
  | "dialing"
  | "ringing"
  | "connected"
  | "ending"
  | "ended"
  | "failed"
  | "uncertain";
export type Line = {
  role: "Assistant" | "Remote" | "Operator" | "Context";
  text: string;
  ms: number;
};
export type Pickup =
  | "unknown"
  | "screening"
  | "waiting"
  | "conversation"
  | "hold"
  | "phoneMenu"
  | "voicemail"
  | "waitingTone"
  | "sendingMessage"
  | "leavingMessage"
  | "mailboxMenu";
export type Row = {
  id: string;
  live: boolean;
  started: number;
  destination: string;
  voice: string;
  phase: Phase;
  pickup?: Pickup;
  voicemailLine?: number;
  voicemailStatus?:
    "disabled" | "notSent" | "unverified" | "incomplete" | "attempted";
  speechAfterPrompt?: boolean;
  elapsed: number;
  connected: number | null;
  estimate: number;
  usage: number | null;
  finalized: boolean;
  reason: string;
  session: string | null;
  recording: boolean;
  saved: boolean;
  transfer: boolean;
  transferResult?: "submitted" | "rejected" | "unknown";
  remoteTurns: number;
  assistantTurns: number;
};
export type Call = Row & {
  screeningRemaining?: number | null;
  canSendVoicemail?: boolean;
  lines: Line[];
  levels: number[][];
  notice: string;
  capturing?: boolean;
  detailOptions: DetailField[];
  handoff?: Handoff;
};
export const busy = (s?: Row | null) =>
  !!s && ["dialing", "ringing", "connected", "ending"].includes(s.phase);
export const time = (ms: number) => {
  const t = Math.floor(ms / 1000);
  return [Math.floor(t / 60), t % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
};
export const money = (n: number) => "$" + n.toFixed(2);
export const phone = (n: string) =>
  n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "+1 ($1) $2-$3");
export const title = (s: string) => s[0].toUpperCase() + s.slice(1);
export const native = isTauri();
export async function api<T = void>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (native) return invoke<T>(name, args);
  if (import.meta.env.DEV)
    return (await import("./preview")).preview(name, args) as T;
  throw new Error("Open the Switchboard desktop app.");
}
