/** Par de `writer/template.py`: o texto do aviso, montado só com os fatos. */

import { parts, weekday, type Day } from "./dates";
import { MESSAGES, type Lang, type Messages } from "./spec";
import { sum, type Facts } from "./types";

export interface Message {
  title: string;
  lines: readonly string[];
  footer: string;
  button: string;
}

export const fill = (template: string, values: Readonly<Record<string, string | number>>): string =>
  template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));

export function money(value: number, lang: Lang): string {
  const { prefix, thousands, suffix } = MESSAGES[lang].money;
  const digits = String(value).replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
  return `${prefix}${digits}${suffix}`;
}

export function formatDate(day: Day, lang: Lang): string {
  const text = MESSAGES[lang];
  const date = parts(day);
  return fill(text.date, {
    weekday: text.weekdays[weekday(day)] ?? "",
    day: date.day,
    month: text.months[date.month - 1] ?? "",
  });
}

export function compose(facts: Facts, note?: string): Message {
  const { lang } = facts;
  const text = MESSAGES[lang];
  const total = sum(facts.cost);
  const lines = [trip(facts, text), cost(facts, text), why(facts, text)];
  if (facts.returned) lines.push(text.back);
  else if (facts.lastAlert !== null) {
    lines.push(fill(text.again, { last: money(facts.lastAlert, lang) }));
  }
  if (note) lines.push(note);
  return {
    title: fill(text.headline[facts.kind], {
      origin: facts.origin,
      destination: facts.destination,
      total: money(total, lang),
    }),
    lines,
    footer: fill(text.next, {
      bought: text.commands.bought,
      stop: text.commands.stop,
      target_command: text.commands.target,
      example: Math.max(10, Math.floor((total * 9) / 100) * 10),
    }),
    button: text.button,
  };
}

function trip(facts: Facts, text: Messages): string {
  const depart = formatDate(facts.depart, facts.lang);
  if (facts.comeback === null) {
    return fill(text.trip.one_way, { depart, airline: facts.airline });
  }
  const comeback = formatDate(facts.comeback, facts.lang);
  return fill(text.trip.round, { depart, comeback, airline: facts.airline });
}

function cost(facts: Facts, text: Messages): string {
  const { cost, lang } = facts;
  let line = fill(text.cost.fare, { fare: money(cost.fare, lang) });
  if (cost.bags) line += ` + ${fill(text.cost.bags, { bags: money(cost.bags, lang) })}`;
  if (cost.seat) line += ` + ${fill(text.cost.seat, { seat: money(cost.seat, lang) })}`;
  if (cost.credit) line += ` − ${fill(text.cost.credit, { credit: money(cost.credit, lang) })}`;
  return `${line} = ${money(sum(cost), lang)}.`;
}

function why(facts: Facts, text: Messages): string {
  const gap = facts.target - sum(facts.cost);
  let key: keyof Messages["why"] = facts.kind;
  if (facts.kind === "target" && gap === 0) key = "target_exact";
  else if (facts.kind === "deadline" && facts.daysLeft <= 1) {
    key = facts.daysLeft === 1 ? "deadline_one" : "deadline_today";
  }
  return fill(text.why[key], {
    gap: money(gap, facts.lang),
    target: money(facts.target, facts.lang),
    ceiling: money(facts.ceiling, facts.lang),
    days: facts.daysLeft,
  });
}
