import examples from "./scenarios.json";
import { hasReviewMenu, isAutomated } from "./voicemail";
import { type Line, type Row, type Rehearsal } from "./model";

export type Scenario = keyof typeof examples;
export const scenarios = Object.keys(examples) as Scenario[];
export const example = (key: Rehearsal) =>
  scenarios.find((s) => s === key) ? examples[key as Scenario] : undefined;
export function scenarioDraft(key: Rehearsal) {
  const data = example(key);
  return data
    ? { objective: data.objective, destination: data.destination, topic: "" }
    : {};
}

export type Highlight = {
  kind: string;
  label: string;
  value: string;
  status: string;
  line: number;
  quote: string;
};
export type Recap = { name: string; summary: string; highlights: Highlight[] };
export type RecapState =
  | { state: "local" | "pending" }
  | { state: "unavailable"; message: string }
  | { state: "ready"; data: Recap; cost: number | null };

type Source = Pick<Row, "destination" | "live" | "pickup">;
export function scenarioFor(row: Source, lines: Line[]) {
  if (row.live || !lines.length) return;
  return scenarios.find((id) => {
    const sample = examples[id];
    return (
      sample.destination === row.destination.replace(/[ ()-]/g, "") &&
      sample.lines.every(
        (line, i) =>
          line.text === lines[i]?.text && line.role === lines[i]?.role,
      ) &&
      lines.length === sample.lines.length
    );
  });
}

// Rebuild only the parts of a rehearsal that the user actually heard.
// A participant may end early, insert instructions, or trigger a handoff.
function simulated(row: Source, lines: Line[]): Recap | undefined {
  for (const example of Object.values(examples)) {
    if (example.destination !== row.destination.replace(/[ ()-]/g, ""))
      continue;
    const highlights: Highlight[] = [];
    for (const item of example.highlights) {
      const source = example.lines[item.line];
      const line = lines.findIndex(
        (l) => l.role === source.role && l.text === source.text,
      );
      if (line < 0) continue;
      const status =
        item.kind === "appointment" &&
        !lines.some((l) => l.text === example.lines[2].text)
          ? "Offered"
          : item.status;
      highlights.push({ ...item, line, status });
    }
    if (highlights.length)
      return { name: example.name, summary: "", highlights };
  }
}

const meaningful =
  /\b(need|must|call|reply|return|email|bring|send|extension|credit|case|available|require|open|book|confirm|price|appointment|follow.up|remember|visit)\w*|\d/i;
const instruction =
  /\b(please (?!do\b)\w+|need (?:you|a call)|call (?:us |me )?(?:back|from)|bring|send|ask for extension|caller id|follow up)\b/i;
const limited = (s: string, n: number) =>
  s.length <= n ? s : s.slice(0, n).trimEnd() + "…";
export function localRecap(row: Source, lines: Line[]): Recap {
  if (isAutomated(row.pickup) || hasReviewMenu(lines))
    return { name: "", summary: "", highlights: [] };
  if (!row.live) {
    const scripted = simulated(row, lines);
    if (scripted) return scripted;
  }
  const highlights: Highlight[] = [];
  const seen = new Set<string>();
  const remote = lines.flatMap((l, line) =>
    l.role === "Remote" && l.text.trim() ? [{ ...l, line }] : [],
  );
  const useful = remote.filter(
    (l) => meaningful.test(l.text) || instruction.test(l.text),
  );
  const selected = useful.length
    ? useful
    : remote
        .filter(
          (l) =>
            !/^(thanks|thank you|bye|goodbye|okay|yes|sure|no)[.! ]*$/i.test(
              l.text.trim(),
            ),
        )
        .slice(-1);
  for (const l of selected.slice().reverse()) {
    const text = l.text.trim();
    if (seen.has(text)) continue;
    seen.add(text);
    const task = instruction.test(text);
    highlights.push({
      kind: task ? "task" : "answer",
      label: task ? "Possible follow-up" : "Remote response",
      value: limited(text, 145),
      status: "",
      line: l.line,
      quote: l.text,
    });
    if (highlights.length >= 3) break;
  }
  return { name: "", summary: "", highlights };
}

export function appointmentDay(started: number, source: string) {
  const absolute = source.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (absolute) {
    const [, y, m, d] = absolute.map(Number);
    const date = new Date(y, m - 1, d);
    return date.getFullYear() === y &&
      date.getMonth() === m - 1 &&
      date.getDate() === d
      ? date
      : null;
  }
  const match = source.match(
    /\bthis (Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/i,
  );
  if (!match || !Number.isFinite(started)) return null;
  const date = new Date(started);
  const weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(
    match[1].slice(0, 3).toLowerCase(),
  );
  // Same-day or past references are ambiguous. Retain the speaker's wording instead.
  if (weekday <= date.getDay()) return null;
  date.setDate(date.getDate() + weekday - date.getDay());
  return date;
}

export function findMatches(lines: Line[], search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return [];
  return lines.flatMap((l, i) =>
    l.text.toLowerCase().includes(query) ? [i] : [],
  );
}
