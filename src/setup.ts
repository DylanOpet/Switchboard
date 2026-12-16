import { useCallback, useEffect, useRef, useState } from "react";
import { api, initial, native, type Config, type Draft } from "./model";

export const assistantSteps = ["assistant", "owner", "greeting"] as const;
export type AssistantStep = (typeof assistantSteps)[number];
export const telnyxSteps = [
  "telnyx",
  "sip",
  "security",
  "outbound",
  "callerId",
] as const;
export type TelnyxStep = (typeof telnyxSteps)[number];
export function isTelnyxStep(step: string): step is TelnyxStep {
  return telnyxSteps.some((id) => id === step);
}
const finalSteps = ["limits", "privacy", "review"] as const;
// Save the page within each section while keeping the same six setup tabs.
export const setupTabs = [
  "welcome",
  "assistant",
  "openai",
  "telnyx",
  ...finalSteps,
] as const;
export const steps = [
  "welcome",
  ...assistantSteps,
  "openai",
  ...telnyxSteps,
  ...finalSteps,
] as const;
export type Step = (typeof steps)[number];
export function setupTab(step: Step): (typeof setupTabs)[number] {
  if (isTelnyxStep(step)) return "telnyx";
  return step === "owner" || step === "greeting" ? "assistant" : step;
}
export type Prefs = {
  version: 1;
  step: Step;
  finished: boolean;
  voice: string;
  autoRecap: boolean;
  recordByDefault: boolean;
  announceByDefault: boolean;
};
export const firstRun: Prefs = {
  version: 1,
  step: "welcome",
  finished: false,
  voice: "marin",
  autoRecap: false,
  recordByDefault: false,
  announceByDefault: true,
};
export function newDraft(live: boolean, prefs: Prefs): Draft {
  return {
    ...initial(live),
    voice: prefs.voice,
    record: live && prefs.recordByDefault,
    omitRecordingNotice:
      live && prefs.recordByDefault && !prefs.announceByDefault,
  };
}
// Opening settings should not erase a manually chosen voice or a per-call privacy choice.
export function withNewDefaults(
  draft: Draft,
  previous: Prefs,
  next: Prefs,
): Draft {
  const voice = previous.voice !== next.voice ? next.voice : draft.voice;
  const changed =
    previous.recordByDefault !== next.recordByDefault ||
    previous.announceByDefault !== next.announceByDefault;
  if (!changed || !draft.live) return { ...draft, voice };
  const { record, omitRecordingNotice } = newDraft(true, next);
  return { ...draft, voice, record, omitRecordingNotice };
}
export function international(value: string) {
  const n = value.replace(/[ ().-]/g, "");
  return /^\+[1-9]\d{1,14}$/.test(n) ? n : "";
}
export function allowedConfig(config: Config, value: string): Config {
  const n = international(value);
  if (!n) throw new Error("Include the country code, such as +1 415 555 0142.");
  if (n === international(config.caller))
    throw new Error(
      "Choose a receiving phone different from your outbound caller ID.",
    );
  if (config.allowlist.includes(n)) return config;
  if (config.allowlist.length >= 100)
    throw new Error("Your list is full. Remove a number in Settings first.");
  return { ...config, allowlist: [...config.allowlist, n] };
}
export function costMinutes(config: Config) {
  return Math.min(
    config.seconds / 60,
    config.budget / (0.05 + config.carrierRate),
  );
}
export function testDraft(prefs: Prefs, value: string): Draft {
  return {
    ...newDraft(true, prefs),
    destination: international(value),
    record: false,
    omitRecordingNotice: false,
    topic: "a quick sound check",
    objective:
      "Use the reviewed introduction for a supervised test. Ask whether I can hear you, wait for a reply, repeat the test word I give you, then thank me and say goodbye. Never request personal information or transfer the call.",
  };
}
export type Slot = "openai" | "sip-user" | "sip-password";
export type Service = "openai" | "sip";
export type Stored = Record<Slot, "missing" | "locked" | "invalid" | "stored">;
export type CheckResult = {
  status: "verified" | "failed" | "inconclusive";
  message: string;
};
export type Connection = ReturnType<typeof useConnections>;
// Every open editor must forget the old trunk's confirmation, even if
// importing the new credential only partially succeeded.
export function useCarrierConfig(initial: Config, connection: Connection) {
  const [config, setConfig] = useState(initial);
  const seen = useRef(connection.sipRevision);
  useEffect(() => {
    if (seen.current === connection.sipRevision) return;
    seen.current = connection.sipRevision;
    setConfig((c) => (c.verified ? { ...c, verified: false } : c));
  }, [connection.sipRevision]);
  return [config, setConfig] as const;
}
export function useConnections() {
  const [sipRevision, advanceSip] = useState(0);
  const [slots, setSlots] = useState<Stored | null>(null);
  const [checks, setChecks] = useState<Partial<Record<Service, CheckResult>>>(
    {},
  );
  const [pending, setPending] = useState("");
  const [problem, setProblem] = useState("");
  const [slotProblem, slotError] = useState<Partial<Record<Slot, string>>>({});
  const gate = useRef(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++generation.current;
    try {
      const s = await api<Stored>("credential_status");
      if (id === generation.current) {
        setSlots(s);
        setProblem("");
      }
    } catch {
      if (id === generation.current) {
        setSlots(null);
        setProblem(
          "Unlock your operating system’s credential store and check again.",
        );
      }
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function check(service: Service) {
    if (gate.current || !native) return;
    gate.current = true;
    setPending(service + "-check");
    setChecks((c) => ({ ...c, [service]: undefined }));
    try {
      const result = await api<CheckResult>("check_connection", { service });
      setChecks((c) => ({ ...c, [service]: result }));
    } catch {
      setChecks((c) => ({
        ...c,
        [service]: {
          status: "inconclusive",
          message:
            "Couldn’t finish this check. Check your connection and try again.",
        },
      }));
    } finally {
      setPending("");
      gate.current = false;
    }
  }
  async function change(slot: Slot, clear: boolean, paste?: string) {
    if (gate.current || !native) return;
    gate.current = true;
    setPending(slot);
    if (slot !== "openai") advanceSip((n) => n + 1);
    slotError((e) => ({ ...e, [slot]: undefined }));
    setChecks((c) => ({
      ...c,
      [slot === "openai" ? "openai" : "sip"]: undefined,
    }));
    try {
      await api("credential", { slot, clear, ...(paste ? { paste } : {}) });
    } catch (error) {
      slotError((e) => ({ ...e, [slot]: String(error) }));
    } finally {
      await refresh();
      gate.current = false;
      setPending("");
    }
  }
  return {
    slots,
    checks,
    pending,
    problem,
    slotProblem,
    refresh,
    change,
    check,
    sipRevision,
  };
}
export function hasCredentials(s: Stored | null, service: Service) {
  return service === "openai"
    ? s?.openai === "stored"
    : s?.["sip-user"] === "stored" && s["sip-password"] === "stored";
}
export const guideUrls = {
  openaiKeys: "https://platform.openai.com/api-keys",
  openaiBilling:
    "https://platform.openai.com/settings/organization/billing/overview",
  telnyx: "https://portal.telnyx.com/",
  telnyxVerifiedNumbers: "https://portal.telnyx.com/#/numbers/verified-numbers",
  telnyxLevels: "https://portal.telnyx.com/#/account/account-levels",
  telnyxVerification:
    "https://support.telnyx.com/en/articles/1130595-account-verification",
  telnyxSecurity: "https://support.telnyx.com/en/articles/4404575-tls-and-srtp",
  telnyxOutbound:
    "https://support.telnyx.com/en/articles/4404448-sip-connection-inbound-outbound-settings",
  telnyxProfiles: "https://portal.telnyx.com/#/outbound-profiles",
  telnyxConnections: "https://portal.telnyx.com/#/voice/connections",
  telnyxNumbers: "https://portal.telnyx.com/#/voice/my-numbers",
  sipDocs: "https://developers.openai.com/api/docs/guides/voice-sip",
  telnyxDocs:
    "https://support.telnyx.com/en/articles/8096455-how-to-configure-a-sip-trunk",
  profiles:
    "https://support.telnyx.com/en/articles/4320411-more-about-outbound-voice-profiles",
} as const;
