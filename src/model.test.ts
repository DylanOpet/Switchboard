import { describe, it, expect } from "vitest";
import {
  busy,
  initial,
  introduction,
  defaultProfile,
  money,
  phone,
  time,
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
});
