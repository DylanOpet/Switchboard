import { describe, it, expect } from "vitest";
import { destinations, destinationInput } from "./destinations";

const office = "+14155550142";
const mobile = "+14155550161";
const caller = "+14155550100";
const unnamed = "+14155550176";
const abroad = "+442079460958";
const config = {
  allowlist: [mobile, office, caller, unnamed, abroad],
  allowlistNames: {
    [mobile]: "My phone",
    [office]: "Example PT",
    [caller]: "Outbound",
    [abroad]: "Café London",
  },
  caller,
};
const find = (query: string) => destinations(config, destinationInput(query));

describe("destination search", () => {
  it("ranks exact names first and tolerates initials, slips and accents", () => {
    for (const q of [
      "example",
      "expt",
      "exampel",
      "Exmple",
      "PT ex",
      "example physical therapy",
    ]) {
      expect(find(q).matches[0]?.number, q).toBe(office);
    }
    expect(find("cafe").matches[0]?.number).toBe(abroad);
    expect(find("phone").matches[0]?.number).toBe(mobile);
    const tied = destinations(
      {
        ...config,
        allowlistNames: { [office]: "Clinic", [mobile]: "Clinic South" },
      },
      "clinic",
    );
    expect(tied.matches.map((m) => m.number)).toEqual([office, mobile]);
  });
  it("matches fragments including unnamed entries, but never repairs digit typos", () => {
    expect(find("+1 (415)").matches).toHaveLength(3);
    expect(find("+1 (017) 6").matches[0].number).toBe(unnamed);
    expect(find("+44 20").matches[0].number).toBe(abroad);
    expect(find("+1 (415) 555-0124")).toMatchObject({
      matches: [],
      add: "+14155550124",
      autocomplete: false,
    });
    expect(find("missing").matches).toEqual([]);
  });
  it("only offers new complete numbers and excludes caller ID", () => {
    for (const value of [
      "",
      "+1",
      office.slice(0, -1),
      mobile,
      abroad,
      caller,
      "office",
      "++44",
      "012",
      "++",
      "555abcd",
    ]) {
      expect(find(value).add, value).toBe("");
    }
    expect(find("+1").autocomplete).toBe(false);
    expect(find("outbound").matches).toEqual([]);
    expect(find(caller)).toMatchObject({ own: true, matches: [] });
    expect(find("+44 20 7946 0957").add).toBe("+442079460957");
  });
  it("accepts pasted and hand-entered phone formats", () => {
    for (const n of [
      "4155550142",
      "1 (415) 555-0142",
      "(415) 555-0142",
      "+1 (415) 555-0142",
      "415.555.0142",
      " +1 415 555 0142 ",
    ]) {
      expect(find(n).matches.map((m) => m.number)).toEqual([office]);
      expect(find(n).allowed).toBe(true);
    }
    expect(destinationInput("+1My")).toBe("My");
    expect(destinationInput("Clinic 24")).toBe("Clinic 24");
  });
});
