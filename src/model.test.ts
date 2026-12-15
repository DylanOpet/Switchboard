import { recap } from "./model";
import { describe, it, expect } from "vitest";
import {
  busy,
  initial,
  introduction,
  defaultProfile,
  money,
  phone,
  time,
  highlight,
  type Row,
} from "./model";
describe("Switchboard console", () => {
  it("never copies simulator fields to a live draft", () => {
    expect(initial().objective).toContain("Northside");
    expect(initial().record).toBe(false);
    expect(initial(true)).toMatchObject({
      destination: "",
      objective: "",
      topic: "",
      live: true,
      record: false,
      omitRecordingNotice: false,
    });
  });
  it("keeps AI disclosure with or without a public name", () => {
    const id = defaultProfile.identity;
    expect(
      introduction({ ...id, neutral: true, owner: "Sam Lee" }, "office hours"),
    ).toBe(
      "Hi, this is Avery, Sam Lee’s assistant. I’m calling about office hours.",
    );
    expect(introduction(id)).toBe("Hi, I’m Avery, an AI assistant.");
    expect(
      introduction(
        {
          ...id,
          owner: "Sam Lee",
          pronunciation: "private pronunciation hint",
        },
        "office hours. ",
      ),
    ).toBe(
      "Hi, I’m Avery, Sam Lee’s AI assistant. I’m calling about office hours.",
    );
  });
  it("keeps controls locked while ending", () => {
    for (const phase of ["dialing", "ringing", "connected", "ending"])
      expect(busy({ phase } as Row)).toBe(true);
    for (const phase of ["failed", "ended", "uncertain"])
      expect(busy({ phase } as Row)).toBe(false);
  });
  it("formats elapsed minutes without wrapping at an hour", () => {
    expect(time(24003)).toBe("00:24");
    expect(time(7200000)).toBe("120:00");
    expect(money((0.05 * 24) / 60)).toBe("$0.02");
  });
  it("keeps other countries in international notation", () => {
    expect(phone("+14155550142")).toBe("+1 (415) 555-0142");
    expect(phone("+442079460123")).toBe("+442079460123");
  });
  it("extracts remote evidence and avoids inventing outcomes", () => {
    expect(
      highlight([{ role: "Assistant", text: "Booked", ms: 0 }]),
    ).toBeUndefined();
    expect(
      highlight([
        { role: "Remote", ms: 0, text: "Open at 4." },
        { role: "Operator", ms: 1, text: "Cancel" },
        { role: "Remote", ms: 2, text: "Bye." },
      ]),
    ).toBe("Open at 4.");
  });
});
it("attributes next steps only to the speaker who requested them", () => {
  const result = recap([
    { role: "Remote", text: "Please bring the form.", ms: 5 },
    { role: "Remote", text: "Open at 4.", ms: 7 },
    { role: "Assistant", text: "I will call back.", ms: 9 },
  ]);
  expect(result).toContainEqual([
    "Possible follow-up",
    "Please bring the form.",
  ]);
  expect(result).toContainEqual([
    "Assistant’s last words",
    "I will call back.",
  ]);
});
it("does not turn a transfer agreement into a follow-up", () => {
  const result = recap([
    { role: "Remote", text: "Yes, please.", ms: 10 },
    {
      role: "Assistant",
      text: "Would you mind calling the number on file?",
      ms: 20,
    },
    { role: "Remote", text: "Sure, we can call the number on file.", ms: 30 },
  ]);
  expect(result).toContainEqual([
    "Remote response",
    "Sure, we can call the number on file.",
  ]);
  expect(result.some(([label]) => label === "Possible follow-up")).toBe(false);
});
it("keeps the caller ID requirement and extension visible after a goodbye", () => {
  const result = recap([
    { role: "Remote", text: "We need a call from your own phone.", ms: 100 },
    { role: "Remote", text: "Use extension two.", ms: 200 },
    { role: "Remote", text: "Bye!", ms: 300 },
  ]);
  expect(result).toContainEqual(["Remote response", "Use extension two."]);
  expect(result).toContainEqual([
    "Possible follow-up",
    "We need a call from your own phone.",
  ]);
});
