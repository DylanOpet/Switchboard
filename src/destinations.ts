import { international } from "./setup";
import type { Config } from "./model";

// PhoneField supplies +1 during digit-by-digit typing. Pasted formatted
// numbers may have no prefix, or already include a US country code.
export function destinationInput(value: string) {
  const text = value.trim().replace(/\s/g, " ");
  if (/^\+1\p{L}/u.test(value)) return value.slice(2);
  if (!/^\+?[\d ().-]+$/.test(text)) return value;
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) {
    if (/^11\d{10}$/.test(digits)) return "+" + digits.slice(1);
    return value.replace(/\s/g, " ");
  }
  if (digits.length === 10) return "+1" + digits;
  if (/^1\d{10}$/.test(digits)) return "+" + digits;
  return value;
}

function words(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function nearby(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return (
      a.slice(i + Number(a.length > b.length)) ===
      b.slice(i + Number(b.length > a.length))
    );
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

function nameRank(name: string, query: string[]) {
  const tokens = words(name);
  const label = tokens.join("");
  const term = query.join("");
  if (!term || !label) return Infinity;
  if (label === term) return 0;
  if (label.startsWith(term)) return 1;
  if (query.every((q) => tokens.some((t) => t.startsWith(q)))) return 2;
  // A saved abbreviation can stand for the last words of the query,
  // e.g. “Example PT” when typing “Example Physical Therapy”.
  const suffix = tokens.at(-1)!;
  if (suffix.length >= 2 && suffix.length <= query.length) {
    const split = query.length - suffix.length;
    if (
      tokens.slice(0, -1).join("") === query.slice(0, split).join("") &&
      query.slice(split).every((word, i) => word[0] === suffix[i])
    )
      return 2;
  }
  if (label.includes(term)) return 3;
  if (query.every((q) => tokens.some((t) => t.startsWith(q) || nearby(q, t))))
    return 4;
  let pos = 0;
  for (const char of label) if (char === term[pos]) pos++;
  return pos === term.length ? 5 : Infinity;
}

// Only names tolerate typos. A full number can never autocomplete to a
// different number, even when its digits occur in a longer allowed entry.
export function destinations(
  config: Pick<Config, "caller" | "allowlist" | "allowlistNames">,
  value: string,
) {
  const text = value.trim();
  const numeric = /^[+0-9 ().-]*$/.test(text);
  const digits = text.replace(/\D/g, "");
  const target = international(text);
  const caller = international(config.caller);
  const allowed = !!target && config.allowlist.includes(target);
  const own = !!target && target === caller;
  const complete =
    !!target &&
    (target.startsWith("+1") ? target.length === 12 : target.length >= 7);
  const add = complete && !allowed && !own ? target : "";
  const term = words(text);
  const local = text.startsWith("+1") ? digits.slice(1) : digits;
  const matches = config.allowlist
    .flatMap((number) => {
      if (number === caller) return [];
      const name = config.allowlistNames?.[number] ?? "";
      let rank = 0;
      if (numeric && digits) {
        if (number === target) rank = 0;
        else if (
          allowed ||
          own ||
          (target.startsWith("+1") && target.length >= 12)
        )
          return [];
        else if (number.startsWith("+" + digits)) rank = 1;
        else if (local && number.slice(1).startsWith(local)) rank = 2;
        else if (local && number.slice(1).includes(local)) rank = 3;
        else return [];
      } else if (!numeric) rank = nameRank(name, term);
      return Number.isFinite(rank) ? [{ number, name, rank }] : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.name || a.number).localeCompare(b.name || b.number),
    );
  return {
    matches,
    add,
    allowed,
    own,
    target,
    autocomplete: !!(numeric ? local : term.length) && !add && !own,
  };
}
