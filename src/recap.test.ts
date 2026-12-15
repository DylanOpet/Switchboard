import { describe, it, expect } from "vitest";
import { type Line } from "./model";
import {
  appointmentDay,
  findMatches,
  localRecap,
  scenarioFor,
  scenarios,
  example,
} from "./recap";

const remote = (text: string): Line => ({ text, role: "Remote", ms: 0 });
const live = { live: true, destination: "+14155550142" };
describe("local conversation highlights", () => {
  it("uses remote evidence and keeps source indices across operator entries", () => {
    const lines: Line[] = [{ role: "Assistant", text: "Booked", ms: 0 }];
    expect(localRecap(live, lines).highlights).toEqual([]);
    lines.push(
      remote("Open at 4."),
      { role: "Operator", ms: 1, text: "Cancel" },
      remote("Bye."),
    );
    expect(localRecap(live, lines).highlights).toMatchObject([
      { line: 1, quote: "Open at 4.", label: "Remote response" },
    ]);
  });
  it("attributes follow-up requests to the remote party", () => {
    expect(
      localRecap(live, [
        remote("Please bring the form."),
        remote("Open at 4."),
        { role: "Assistant", text: "I will call back.", ms: 9 },
      ]).highlights,
    ).toMatchObject([
      { label: "Remote response", line: 1 },
      { label: "Possible follow-up", value: "Please bring the form." },
    ]);
  });
  it("does not turn a transfer agreement into a task", () => {
    expect(
      localRecap(live, [
        remote("Yes, please."),
        {
          role: "Assistant",
          text: "Would you mind calling the number on file?",
          ms: 20,
        },
        remote("Sure, we can call the number on file."),
      ]).highlights,
    ).toMatchObject([{ line: 2, label: "Remote response" }]);
  });
  it("keeps the caller ID requirement and extension visible after a goodbye", () => {
    expect(
      localRecap(live, [
        remote("We need a call from your own phone."),
        remote("Use extension two."),
        remote("Bye!"),
      ]).highlights,
    ).toMatchObject([
      { line: 1, label: "Remote response" },
      { line: 0, label: "Possible follow-up" },
    ]);
  });
  it("does not infer results from a destination, a live script match or an unheard line", () => {
    for (const id of scenarios) {
      const data = example(id)!;
      const row = { destination: data.destination, live: false };
      const lines = data.lines as Line[];
      expect(scenarioFor(row, lines)).toEqual(id);
      expect(scenarioFor({ ...row, live: true }, lines)).toBeUndefined();
      expect(localRecap({ ...row, live: true }, lines).name).toBe("");
      expect(localRecap(row, []).highlights).toEqual([]);
      for (let i = 1; i < lines.length; i++) {
        const part = lines.slice(0, i);
        expect(scenarioFor(row, part)).toBeUndefined();
        expect(
          localRecap(row, part).highlights.every((h) =>
            part[h.line]?.text.includes(h.quote),
          ),
        ).toBe(true);
      }
      for (const fact of localRecap(row, lines).highlights)
        expect(lines[fact.line].text).toContain(fact.quote);
    }
    const row = {
      destination: example("appointment")!.destination,
      live: false,
    };
    expect(
      localRecap(row, example("appointment")!.lines.slice(0, 2) as Line[])
        .highlights[0].status,
    ).toBe("Offered");
  });
  it("only resolves an unambiguous upcoming weekday or an exact calendar date", () => {
    const start = new Date(2026, 11, 15, 12).getTime();
    expect(appointmentDay(start, "2:30 PM this Friday")?.getDate()).toBe(18);
    expect(appointmentDay(start, "this Tuesday")).toBeNull();
    expect(appointmentDay(start, "this Monday")).toBeNull();
    expect(appointmentDay(start, "Friday")).toBeNull();
    expect(appointmentDay(start, "2026-02-29")).toBeNull();
    expect(appointmentDay(start, "2028-02-29")?.getDate()).toBe(29);
  });
  it("searches messages literally across speakers and ignores whitespace", () => {
    expect(
      findMatches([remote("A+B"), remote("AAAB"), remote("a+b")], " A+b "),
    ).toEqual([0, 2]);
    expect(findMatches([remote("Hello")], "  ")).toEqual([]);
  });
});
