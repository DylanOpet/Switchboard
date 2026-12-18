// Vite browser preview only. This module is removed from production builds.
import {
  busy,
  defaults,
  defaultProfile,
  introduction,
  fieldLabels,
  initial,
  type PrivateDetails,
  type ProfileSummary,
  type DetailField,
  type Call,
  type Config,
  type Draft,
  type Review,
  type Rehearsal,
  type Row,
} from "./model";
import { example, scenarios } from "./recap";
import {
  isMailbox,
  isScreening,
  messageLimit,
  voicemailPreview,
  suggestedBody,
} from "./voicemail";
import { firstRun, steps, type Prefs } from "./setup";
let prefs = firstRun;
let config = defaults,
  review: Review | undefined,
  call: Call | null = null;
let records: Row[] = [];
let profile = defaultProfile;
let details: PrivateDetails = {
  fullName: "",
  birthDate: "",
  phone: "",
  email: "",
  address: "",
};
let opening = "";
let voicemail: string | null = null;
let manualAt: number | null = null;
let keepWaiting = false;
let personAnswered = false;
let screeningActivity = 5000;
let scenario: Rehearsal = "conversation";
const saved = new Map<string, Call["lines"]>();
function update() {
  if (!call || !busy(call)) return;
  const c = call;
  c.elapsed = Date.now() - c.started;
  c.estimate = (c.elapsed * 0.05) / 60000;
  c.phase =
    c.elapsed < 650 ? "dialing" : c.elapsed < 2400 ? "ringing" : "connected";
  if (c.phase === "connected") c.connected = 2400;
  const t = c.elapsed - 2400;
  const messageAt = manualAt ?? 15000;
  c.canSendVoicemail = false;
  let script: [number, "Assistant" | "Remote", string][] = [
    [0, "Assistant", opening],
    [
      7000,
      "Remote",
      "Hi there, thanks for calling Northside Auto. Let me check our schedule for this Friday afternoon. One moment please.",
    ],
    [
      16000,
      "Remote",
      "We have an opening at 2:30 PM this Friday. Would you like me to book that for you?",
    ],
    [
      21000,
      "Assistant",
      "Thanks. I’m only checking availability today. I’ll pass that time along.",
    ],
    [28000, "Remote", "Of course. Just give us a call when you’re ready."],
  ];
  const who =
    profile.identity.owner.trim().split(/\s+/)[0] ||
    "the person I’m calling for";
  const sample = example(scenario);
  if (sample) {
    script = sample.lines.map((l) => [
      l.ms,
      l.role as "Assistant" | "Remote",
      l.text,
    ]);
  } else if (
    scenario === "screening" ||
    scenario === "screeningTimeout" ||
    scenario === "voicemail"
  ) {
    script = [
      [
        0,
        "Remote",
        "Hi, if you record your name and reason for calling, I’ll see if this person is available.",
      ],
      [5000, "Assistant", opening],
    ];
    if (t >= 0)
      c.pickup = personAnswered
        ? "conversation"
        : t < 5000
          ? "screening"
          : "waiting";
    if (scenario === "screening") {
      script.push(
        [13000, "Remote", "Hello, how can I help?"],
        [16000, "Assistant", "Hi, thanks for taking my call."],
        [20000, "Remote", "Please hold while I check."],
        [28000, "Remote", "Thanks for waiting. I have your answer."],
        [33000, "Assistant", "Great, thanks for your help. Goodbye!"],
      );
      if (t >= 13000)
        c.pickup = t >= 20000 && t < 28000 ? "hold" : "conversation";
    } else if (scenario === "voicemail") {
      script.push(
        [8000, "Remote", "Thanks. Please stay on the line."],
        [
          11000,
          "Remote",
          "I’m sorry, this person is not available. If you would like to leave an additional message, please reply after the tone.",
        ],
      );
      if (t >= 8000) screeningActivity = Math.max(screeningActivity, 8000);
      if (t >= 11000 && !personAnswered) {
        c.pickup =
          t < 11600
            ? "voicemail"
            : t < messageAt || !voicemail
              ? "waitingTone"
              : "leavingMessage";
        c.canSendVoicemail =
          c.pickup === "waitingTone" && !!voicemail && t >= 11650;
        if (voicemail) script.push([messageAt, "Assistant", voicemail]);
      }
    }
    const seconds = config.screeningSeconds ?? 90;
    c.screeningRemaining =
      isScreening(c.pickup) && !keepWaiting && seconds
        ? Math.max(
            0,
            seconds -
              Math.floor(
                Math.max(0, t - (t < 5000 ? 0 : screeningActivity)) / 1000,
              ),
          )
        : null;
  } else if (scenario === "requiresCallerId") {
    script = [
      [0, "Assistant", opening],
      [
        5000,
        "Remote",
        "We need a call from the personal phone number we have on file.",
      ],
      [
        9000,
        "Assistant",
        `I totally understand, that’s super valid. Is there a direct number or extension ${who} can use to reach you?`,
      ],
      [15000, "Remote", "Use the main line and ask for extension two."],
      [19000, "Assistant", "Extension two. Thanks for your help!"],
    ];
  } else if (scenario !== "conversation") {
    script = [
      [0, "Assistant", opening],
      [
        5000,
        "Remote",
        "I’m sorry, but I need to speak to the person you’re calling for directly.",
      ],
      [
        9000,
        "Assistant",
        `I totally understand, that’s super valid. Would it work if I connected you with ${who} now?`,
      ],
      [15000, "Remote", "Yes, please."],
    ];
    if (t >= 16000) c.notice = "Simulated ringing · No phone connection";
    if (scenario === "unavailable") {
      script.push(
        [
          21000,
          "Assistant",
          `Sorry, I couldn’t get the call through. Would you mind calling ${who} at the number you have on file?`,
        ],
        [27000, "Remote", "Sure, we can call the number on file."],
      );
      if (t >= 21000) c.notice = "Simulated no answer · Offering a callback";
    }
  }
  for (const [ms, role, text] of script)
    if (
      ms <= t &&
      !c.lines.some((l) => l.ms === ms && l.role === role && l.text === text)
    ) {
      if (scenario === "voicemail" && ms === messageAt && role === "Assistant")
        c.voicemailLine = c.lines.length;
      c.lines.push({ ms, role, text });
      if (role === "Remote") c.remoteTurns++;
      else c.assistantTurns++;
    }
  c.levels = Array.from(
    { length: Math.min(158, Math.floor(c.elapsed / 160) + 1) },
    (_, i) => {
      const pos = Math.max(0, c.elapsed - 25120) + i * 160 - 2400;
      const last = script.filter((s) => s[0] <= pos).at(-1);
      if (!last) return [0, 0];
      const a = (pos - last[0]) / 1000;
      const v =
        100 *
        Math.abs(Math.sin(a * 1.75)) ** 2 *
        Math.max(0, 1 - a / 6.2) ** 0.5 *
        (0.7 + 0.29 * Math.sin(a * 17));
      return last[1] === "Remote" ? [0, v] : [v, 0];
    },
  );
  if (c.elapsed >= config.seconds * 1000) end("Time limit reached");
  else if (c.estimate >= config.budget) end("Estimated spend limit reached");
  else if (c.screeningRemaining === 0) end("No answer after screening");
  else if (
    scenario === "voicemail" &&
    !personAnswered &&
    !voicemail &&
    t >= 11500
  )
    end("Voicemail detected · No message requested");
  else if (scenario === "voicemail" && !personAnswered && t >= messageAt + 4800)
    end("Simulated voicemail complete");
  else if (scenario === "answered" && t >= 20000) {
    c.transfer = true;
    end("Simulated answer · Assistant stepped off");
  } else if (scenario === "requiresCallerId" && t >= 23000) {
    end("Simulated direct call required");
  } else if (scenario === "unavailable" && t >= 31000) {
    end("Simulated missed transfer · Callback requested");
  } else if (
    scenario !== "screeningTimeout" &&
    t >= (sample?.duration ?? 39) * 1000
  )
    end("Simulation complete");
}
function end(reason: string) {
  if (call) {
    call.phase = "ended";
    call.reason = reason;
    records = [call, ...records];
  }
}
export function preview(name: string, a: Record<string, unknown>): unknown {
  switch (name) {
    case "call_recap":
      return { state: "local" };
    case "example_summary": {
      const sample = example(a.scenario as Rehearsal);
      if (
        !sample ||
        busy(call) ||
        call?.live ||
        (call &&
          !call.saved &&
          call.lines.some((l) => l.role === "Operator" || l.role === "Context"))
      )
        throw Error("Choose New call before switching examples.");
      scenario = a.scenario as Rehearsal;
      call = {
        id: crypto.randomUUID(),
        live: false,
        started: Date.now(),
        phase: "ended",
        destination: sample.destination,
        voice: "marin",
        elapsed: sample.duration * 1000 + 2400,
        connected: 2400,
        estimate: 0,
        usage: null,
        finalized: false,
        reason: "Simulation complete",
        session: null,
        recording: false,
        saved: false,
        transfer: false,
        remoteTurns: 2,
        assistantTurns: 2,
        lines: structuredClone(sample.lines) as Call["lines"],
        levels: [],
        notice: "",
        detailOptions: [],
      };
      review = undefined;
      records = [call, ...records];
      return structuredClone(call);
    }
    case "setup_state":
      return structuredClone(prefs);
    case "save_setup":
      prefs = structuredClone(a.prefs as Prefs);
      return prefs;
    case "credential_status":
      return {
        openai: "missing",
        "sip-user": "missing",
        "sip-password": "missing",
      };
    case "settings":
      return config;
    case "configure":
      return (config = a.config as Config);
    case "credentials":
      return [false, false, false];
    case "assistant_profile":
      return structuredClone(profile);
    case "profile_details":
      return structuredClone(details);
    case "save_profile": {
      if (a.details) details = structuredClone(a.details as PrivateDetails);
      profile = {
        identity: a.identity as ProfileSummary["identity"],
        revision: crypto.randomUUID(),
        available: (Object.keys(fieldLabels) as DetailField[]).filter((f) =>
          details[f].trim(),
        ),
      };
      review = undefined;
      return structuredClone(profile);
    }
    case "review": {
      const draft = a.draft as Draft;
      if (draft.live) break;
      if (
        !/^\+[1-9]\d{1,14}$/.test(draft.destination.replace(/[ ()-]/g, "")) ||
        !draft.objective.trim()
      )
        throw Error("Enter a number with country code and an objective.");
      const intro = introduction(profile.identity, draft.topic);
      const script = voicemailPreview(draft, profile.identity);
      if (
        draft.voicemail.mode === "custom" &&
        Array.from(draft.voicemail.message).length > messageLimit
      )
        throw Error("Shorten the voicemail message before review.");
      if (script !== null && (!script || /[<>]/.test(script)))
        throw Error("Enter a voicemail message without angle brackets.");
      if (
        draft.voicemail.callback &&
        (draft.voicemail.callback !== "+14155550188" ||
          draft.destination.replace(/[ ()-]/g, "") === draft.voicemail.callback)
      )
        throw Error(
          "Choose a different allowed number for voicemail callbacks.",
        );
      return (review = {
        intro,
        voicemailPreview: script,
        profile: { ...profile, available: [] },
        draft,
        config,
        token: crypto.randomUUID(),
        expires: Date.now() + 120000,
        greeting: "Use the public introduction and a brief reason for calling.",
        rules: "Simulator only. No external actions.",
      });
    }
    case "authorize":
      if (review && a.token === review.token && !a.autoHandoff) {
        scenario = (a.scenario as Rehearsal) || "conversation";
        const d = review.draft;
        voicemail = review.voicemailPreview;
        manualAt = null;
        keepWaiting = false;
        personAnswered = false;
        screeningActivity = 5000;
        opening =
          review.intro +
          (d.topic.trim()
            ? ""
            : ["voicemail", "screening", "screeningTimeout"].includes(scenario)
              ? " " + suggestedBody(d)
              : d.objective === initial().objective
                ? " I’m calling to check on an oil change for Friday afternoon."
                : " This is a simulated call.");
        review = undefined;
        call = {
          id: crypto.randomUUID(),
          live: false,
          started: Date.now(),
          phase: "dialing",
          destination: example(scenario)?.destination ?? d.destination,
          voice: d.voice,
          elapsed: 0,
          connected: null,
          estimate: 0,
          usage: null,
          finalized: false,
          reason: "",
          session: null,
          recording: false,
          saved: false,
          transfer: false,
          remoteTurns: 0,
          assistantTurns: 0,
          lines: [],
          levels: [],
          notice: "",
          detailOptions: [],
        };
        return structuredClone(call);
      }
      break;
    case "snapshot":
      update();
      return structuredClone(call);
    case "history":
      return records;
    case "discard":
      call = null;
      voicemail = null;
      return;
    case "control":
      if (call && call.id === a.id && busy(call)) {
        if (a.kind === "hangup") return end("Ended by operator");
        if (call.phase !== "connected")
          throw Error("Wait for a connected call.");
        if (a.kind === "sendVoicemail") {
          update();
          if (
            call.phase !== "connected" ||
            !call.canSendVoicemail ||
            a.value ||
            manualAt !== null
          )
            throw Error("Voicemail is unavailable or already requested.");
          manualAt = call.elapsed - 2400;
          update();
          return;
        }
        if (a.kind === "keepWaiting" && call.screeningRemaining != null) {
          keepWaiting = true;
          call.screeningRemaining = null;
          return;
        }
        if (
          a.kind === "personAnswered" &&
          (isScreening(call.pickup) ||
            call.pickup === "voicemail" ||
            call.pickup === "waitingTone")
        ) {
          personAnswered = true;
          call.canSendVoicemail = false;
          call.pickup = "conversation";
          call.screeningRemaining = null;
          return;
        }
        if (isMailbox(call.pickup))
          throw Error(
            "Only the reviewed message can be sent during voicemail.",
          );
        if (isScreening(call.pickup) && a.kind === "transfer")
          throw Error("Wait for a person to answer.");
        if (a.kind === "transfer") end("Simulated transfer");
        if (a.kind === "tone") call.notice = "Simulated keypad tone sent.";
        if (a.kind === "context" || a.kind === "instruct") {
          const ms = Math.max(0, call.elapsed - 2400);
          call.lines.push({
            role: a.kind === "context" ? "Context" : "Operator",
            text: String(a.value).trim(),
            ms,
          });
          if (a.kind === "instruct") {
            screeningActivity = Math.max(ms, screeningActivity);
            call.lines.push({
              role: "Assistant",
              text: "Instruction received for this rehearsal.",
              ms,
            });
            call.assistantTurns++;
          }
        }
      }
      return;
    case "approve_transcript":
      if (call) {
        call.saved = true;
        saved.set(call.id, call.lines);
      }
      return;
    case "transcript":
      return saved.get(String(a.id));
    case "remove":
      records = records.filter((r) => r.id !== a.id);
      saved.delete(String(a.id));
      if (call?.id === a.id) call = null;
      return;
  }
  throw Error(
    "Live calls and credentials require the Switchboard desktop app.",
  );
}

// Preview links can only open bundled samples or known setup steps.
if (typeof window !== "undefined") {
  const params = new URLSearchParams(window.location.search);
  const sample = scenarios.find((s) => s === params.get("example"));
  if (sample) preview("example_summary", { scenario: sample });
  else {
    const stage = steps.find((id) => id === params.get("setup"));
    if (stage) prefs = { ...firstRun, step: stage };
  }
}
