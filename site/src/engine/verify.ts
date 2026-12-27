/** Par de `writer/verify.py`: confere a frase do modelo antes de alguém ler. */

import { parts } from "./dates";
import { AIRLINES, CITIES, MESSAGES, type Lang } from "./spec";
import { sum, type Facts } from "./types";

export const MAX_LENGTH = 240;

export type MarkKind =
  | "money"
  | "percent"
  | "days"
  | "readings"
  | "number"
  | "airline"
  | "city"
  | "month"
  | "promise"
  | "length"
  | "markup";

export interface Mark {
  start: number;
  end: number;
  kind: MarkKind;
  ok: boolean;
}

export interface Verdict {
  ok: boolean;
  marks: readonly Mark[];
}

const NUMBER = /(\d{1,3}(?:[.,\u00a0\u202f ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/g;
const MONEY_BEFORE = /(?:r\$|brl)\s*$/;
const MONEY_AFTER = /^\s*(?:r\$|brl|reais|real)/;
const PERCENT_AFTER = /^\s*%/;
const DAYS_AFTER = /^\s*(?:dias?|days?|giorni|giorno|jours?)\b/;
const READINGS_AFTER = /^\s*(?:leituras?|readings?|lecturas?|letture|lettura|releves?)\b/;
const MARKUP = /[<>\n]|https?:|www\./g;

/** Minúsculas sem acento, um caractere por caractere, para as posições continuarem valendo. */
export const fold = (text: string): string =>
  Array.from(text, (char) => char.normalize("NFD").charAt(0).toLowerCase().charAt(0)).join("");

export function verify(text: string, facts: Facts): Verdict {
  const plain = fold(text);
  const marks: Mark[] = [
    ...numbers(plain, facts),
    ...names(plain, "airline", Object.values(AIRLINES), [facts.airline]),
    ...names(plain, "city", Object.values(CITIES), [facts.origin, facts.destination]),
    ...months(plain, facts),
    ...promises(plain, facts.lang),
  ];
  if (text.trim() === "" || text.length > MAX_LENGTH) {
    marks.push({
      start: Math.min(MAX_LENGTH, text.length),
      end: text.length,
      kind: "length",
      ok: false,
    });
  }
  marks.push(
    ...find(MARKUP, text).map((span) => ({ ...span, kind: "markup" as const, ok: false })),
  );
  marks.sort((a, b) => a.start - b.start || a.end - b.end);
  return { ok: marks.every((mark) => mark.ok), marks };
}

function find(pattern: RegExp, text: string): { start: number; end: number }[] {
  return Array.from(text.matchAll(pattern), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

export function allowedNumbers(facts: Facts): Readonly<Record<string, ReadonlySet<number>>> {
  const { cost, lastAlert } = facts;
  const total = sum(cost);
  const totals = [facts.target, facts.ceiling, ...(lastAlert === null ? [] : [lastAlert])];
  const amounts = [
    ...[cost.fare, cost.bags, cost.seat, cost.credit, total, ...totals],
    ...totals.map((other) => other - total),
  ];
  const percents = totals.flatMap((other) => {
    const change = Math.abs(other - total) * 100;
    return [Math.floor(change / other), Math.floor((2 * change + other) / (2 * other))];
  });
  const dates = [facts.depart, ...(facts.comeback === null ? [] : [facts.comeback])].map(parts);
  return {
    money: new Set(amounts.filter((amount) => amount > 0)),
    percent: new Set(percents.filter((percent) => percent > 0)),
    days: new Set([facts.daysLeft]),
    readings: new Set([facts.readings]),
    number: new Set(dates.flatMap((date) => [date.day, date.year])),
  };
}

function numbers(plain: string, facts: Facts): Mark[] {
  const allowed = allowedNumbers(facts);
  return Array.from(plain.matchAll(NUMBER), (match) => {
    const start = match.index;
    const end = start + match[0].length;
    const kind = unit(plain.slice(0, start), plain.slice(end));
    const whole = Number((match[1] ?? "").replace(/\D/g, ""));
    const cents = Number((match[2] ?? "0").padEnd(2, "0"));
    return { start, end, kind, ok: cents === 0 && (allowed[kind]?.has(whole) ?? false) };
  });
}

function unit(before: string, after: string): MarkKind {
  if (MONEY_BEFORE.test(before) || MONEY_AFTER.test(after)) return "money";
  if (PERCENT_AFTER.test(after)) return "percent";
  if (DAYS_AFTER.test(after)) return "days";
  return READINGS_AFTER.test(after) ? "readings" : "number";
}

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function names(
  plain: string,
  kind: MarkKind,
  known: readonly string[],
  accepted: readonly string[],
): Mark[] {
  const good = new Set(accepted.map(fold));
  const all = [...new Set([...known.map(fold), ...good])].sort();
  return all.flatMap((name) =>
    find(new RegExp(`(?<![a-z0-9])${escape(name)}(?![a-z0-9])`, "g"), plain).map((span) => ({
      ...span,
      kind,
      ok: good.has(name),
    })),
  );
}

function months(plain: string, facts: Facts): Mark[] {
  const text = MESSAGES[facts.lang];
  const good = new Set(
    [facts.depart, ...(facts.comeback === null ? [] : [facts.comeback])].map(
      (day) => parts(day).month,
    ),
  );
  return text.month_names.flatMap((name, index) => {
    const short = escape(fold(text.months[index] ?? "").replace(/\.+$/, ""));
    const pattern = `(?<![a-z])${fold(name)}(?![a-z])|(?<=\\d )${short}(?![a-z])`;
    return find(new RegExp(pattern, "g"), plain).map((span) => ({
      ...span,
      kind: "month" as const,
      ok: good.has(index + 1),
    }));
  });
}

function promises(plain: string, lang: Lang): Mark[] {
  return MESSAGES[lang].promises.flatMap((promise) => {
    const marks: Mark[] = [];
    const needle = fold(promise);
    let start = plain.indexOf(needle);
    while (start >= 0) {
      marks.push({ start, end: start + needle.length, kind: "promise", ok: false });
      start = plain.indexOf(needle, start + 1);
    }
    return marks;
  });
}
