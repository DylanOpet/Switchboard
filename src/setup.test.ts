import { describe, expect, it } from "vitest";
import { defaults, defaultProfile, introduction } from "./model";
import {
  allowedConfig,
  firstRun,
  withNewDefaults,
  hasCredentials,
  international,
  newDraft,
  testDraft,
  costMinutes,
  guideUrls,
  setupTab,
  setupTabs,
  steps,
} from "./setup";

describe("New installation", () => {
  it("uses the AI greeting, stores no phone and leaves recording off", () => {
    expect(firstRun).toMatchObject({
      autoRecap: false,
      recordByDefault: false,
      announceByDefault: true,
      finished: false,
      step: "welcome",
    });
    expect(defaults.allowlist).toEqual([]);
    expect(defaults.caller).toBe("");
    expect(newDraft(true, firstRun)).toMatchObject({
      record: false,
      omitRecordingNotice: false,
      destination: "",
    });
    expect(introduction(defaultProfile.identity)).toContain("AI assistant");
    expect(
      introduction({ ...defaultProfile.identity, neutral: true }),
    ).toContain("AI assistant");
  });
  it("applies opt-in defaults only to ordinary live calls", () => {
    const prefs = {
      ...firstRun,
      recordByDefault: true,
      announceByDefault: false,
      voice: "cedar",
    };
    expect(newDraft(true, prefs)).toMatchObject({
      record: true,
      omitRecordingNotice: true,
      voice: "cedar",
    });
    expect(newDraft(false, prefs)).toMatchObject({
      record: false,
      omitRecordingNotice: false,
    });
    expect(testDraft(prefs, "+1 (415) 555-0142")).toMatchObject({
      record: false,
      omitRecordingNotice: false,
      voice: "cedar",
      destination: "+14155550142",
    });
    expect(
      newDraft(true, { ...prefs, recordByDefault: false }).omitRecordingNotice,
    ).toBe(false);
  });
  it("preserves one-off draft choices unless the matching default changes", () => {
    const draft = {
      ...newDraft(true, firstRun),
      voice: "cedar",
      record: true,
      objective: "Ask about Friday",
    };
    const updated = {
      ...firstRun,
      recordByDefault: true,
      announceByDefault: false,
    };
    expect(
      withNewDefaults(draft, firstRun, { ...firstRun, finished: true }),
    ).toEqual(draft);
    expect(withNewDefaults(draft, firstRun, updated)).toMatchObject({
      voice: "cedar",
      record: true,
      omitRecordingNotice: true,
      objective: "Ask about Friday",
    });
    expect(withNewDefaults(draft, updated, firstRun)).toMatchObject({
      record: false,
      omitRecordingNotice: false,
    });
    expect(
      withNewDefaults(newDraft(false, firstRun), firstRun, updated),
    ).toMatchObject({ record: false, omitRecordingNotice: false });
  });
  it("never lets a stored SIP username stand in for a password", () => {
    expect(hasCredentials(null, "openai")).toBe(false);
    const slots = {
      openai: "stored",
      "sip-user": "stored",
      "sip-password": "locked",
    } as const;
    expect(hasCredentials(slots, "openai")).toBe(true);
    expect(hasCredentials(slots, "sip")).toBe(false);
    expect(hasCredentials({ ...slots, "sip-password": "stored" }, "sip")).toBe(
      true,
    );
  });
  it("teaches the first applicable time or budget limit", () => {
    expect(costMinutes({ ...defaults, seconds: 45, budget: 0.25 })).toBe(0.75);
    expect(costMinutes({ ...defaults, seconds: 1800, budget: 1.5 })).toBe(30);
    expect(
      costMinutes({
        ...defaults,
        seconds: 1800,
        budget: 1.5,
        carrierRate: 0.05,
      }),
    ).toBe(15);
  });
  it("resumes the carrier walkthrough without adding more top-level tabs", () => {
    const start = steps.indexOf("telnyx");
    expect(steps.slice(start - 1, start + 6)).toEqual([
      "openai",
      "telnyx",
      "sip",
      "security",
      "outbound",
      "callerId",
      "limits",
    ]);
    expect([...new Set(steps.map(setupTab))]).toEqual(setupTabs);
    expect(setupTabs).toHaveLength(7); // welcome and six tabs
    for (const step of steps.slice(start, start + 5))
      expect(setupTab(step)).toBe("telnyx");
  });
  it("only offers the approved provider sites", () => {
    for (const raw of Object.values(guideUrls)) {
      const u = new URL(raw);
      expect(u.protocol).toBe("https:");
      expect([
        "platform.openai.com",
        "developers.openai.com",
        "portal.telnyx.com",
        "support.telnyx.com",
      ]).toContain(u.host);
      expect(u.search + u.username + u.password).toBe("");
    }
  });
});
describe("Allowed numbers", () => {
  const config = {
    ...defaults,
    caller: "+14155550100",
    allowlist: ["+14155550101"],
  };
  it("adds only the selected number and never mutates the existing list", () => {
    const next = allowedConfig(config, "+1 (415) 555-0142");
    expect(next.allowlist).toEqual(["+14155550101", "+14155550142"]);
    expect(allowedConfig(next, "+1 415 555 0142")).toBe(next);
    expect(config.allowlist).toHaveLength(1);
  });
  it("rejects ambiguous input, another protocol and the caller itself", () => {
    for (const input of [
      "",
      "+",
      "415 555-0142",
      "+01",
      "sip:example.invalid",
      "+1 415 555 0100 ext 2",
    ]) {
      expect(international(input)).toBe("");
      expect(() => allowedConfig(config, input)).toThrow();
    }
    expect(() => allowedConfig(config, "+1 (415) 555-0100")).toThrow(
      /different/,
    );
  });
});
