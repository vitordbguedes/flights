/** Semente da demonstração em cada dia, escolhida por `scripts/pick-seeds.ts`. */

import { calendarAt, defaultTrip, openingCheck, run, suggestLimits, toWatch } from "./demo";
import { DAY, type Day } from "./engine/dates";
import table from "./seeds.json";

/** Dois caracteres por dia, em base 36. */
const WIDTH = 2;
const CANDIDATES = 36 ** WIDTH;
/** Vezes que o menor custo da janela precisa mudar até o aviso, para a linha do tempo ter história. */
const MIN_MOVES = 5;

/** Quando a tabela acaba, a semente zero continua valendo: a simulação só perde a curadoria. */
export function seedFor(day: Day): string {
  const at = (day - table.inicio) * WIDTH;
  const code = at >= 0 ? table.sementes.slice(at, at + WIDTH) : "";
  return `demo-${Number.parseInt(code || "0", 36)}`;
}

export const codeOf = (index: number): string => index.toString(36).padStart(WIDTH, "0");

/** A página abre em um aviso de meta, com o mês já andado e algumas datas em magenta. */
export function tellsTheStory(seed: string, today: Day): boolean {
  const trip = defaultTrip(today);
  const watch = toWatch(trip, suggestLimits(trip, seed, today), "pt");
  const checks = run(watch, seed, today, []);
  const opening = openingCheck(checks);
  const first = checks[opening];
  if (first?.facts?.kind !== "target") return false;
  if (checks.filter((check) => check.facts).length > 4) return false;
  const day = (first.at - (checks[0]?.at ?? 0)) / DAY;
  if (day < 10 || day > 24) return false;
  const lows = checks.slice(0, opening + 1).map((check) => check.reading.bound);
  if (lows.filter((low, i) => i > 0 && low !== lows[i - 1]).length < MIN_MOVES) return false;
  const inside = calendarAt(watch, seed, first.at).filter((date) => date.bound <= watch.target);
  return inside.length >= 2 && inside.length <= 14;
}

/** Tenta antes a semente da véspera: a mesma história costuma valer por vários dias. */
export function pick(today: Day, yesterday: number | null): number | null {
  if (yesterday !== null && tellsTheStory(`demo-${yesterday}`, today)) return yesterday;
  for (let index = 0; index < CANDIDATES; index += 1) {
    if (tellsTheStory(`demo-${index}`, today)) return index;
  }
  return null;
}
