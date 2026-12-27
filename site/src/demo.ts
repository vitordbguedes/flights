/** A viagem que está na tela e a simulação dela, do primeiro dia ao prazo. */

import { exactCost, lowerBound } from "./engine/cost";
import { DAY, HOUR, weekday, type Day, type Instant } from "./engine/dates";
import { Market } from "./engine/market";
import { simulate, type Outage, type Step } from "./engine/simulation";
import type { Lang } from "./engine/spec";
import { sum, type Decision, type Quote, type Reading, type Watch } from "./engine/types";

export interface Trip {
  origin: string;
  destination: string;
  departFrom: Day;
  departTo: Day;
  stayDays: number | null;
  buyBy: Day;
  bags: number;
}

export interface Limits {
  target: number;
  ceiling: number;
}

/** Só as vezes em que o agente tentou ler; acordar sem nada a fazer não vira ponto. */
export interface Check extends Step {
  reading: Reading;
  decision: Decision;
}

export interface CalendarDay extends Quote {
  bound: number;
}

export const HORIZON_DAYS = 30;
export const WINDOW_DAYS = 42;
export const MAX_WINDOW_DAYS = 84;
export const OUTAGE_HOURS = 72;
const LEAD_DAYS = 49;
const TARGET_PCT = 90;
const CEILING_PCT = 120;

export const startOf = (today: Day): Instant => today * DAY + 12 * HOUR;

export function defaultTrip(today: Day): Trip {
  const earliest = today + LEAD_DAYS;
  const monday = earliest + ((7 - weekday(earliest)) % 7);
  return {
    origin: "SAO",
    destination: "REC",
    departFrom: monday,
    departTo: monday + WINDOW_DAYS - 1,
    stayDays: 5,
    buyBy: today + HORIZON_DAYS,
    bags: 1,
  };
}

export const toWatch = (trip: Trip, limits: Limits, lang: Lang): Watch => ({
  ...trip,
  ...limits,
  seatFee: 0,
  pointsCredit: {},
  airlines: [],
  weekdays: [],
  lang,
});

const markets = new Map<string, Market>();

/** O mercado de uma rota não depende da meta: guardar evita recalcular enquanto ela é arrastada. */
export function marketFor(seed: string, trip: Trip): Market {
  const key = `${seed}|${trip.origin}|${trip.destination}`;
  let market = markets.get(key);
  if (!market) {
    market = new Market(seed, trip.origin, trip.destination);
    if (markets.size > 8) markets.clear();
    markets.set(key, market);
  }
  return market;
}

/** Custo mínimo de cada dia: a tarifa que a varredura traz mais a mala mais barata. */
export function calendarAt(watch: Watch, seed: string, at: Instant): CalendarDay[] {
  return marketFor(seed, watch)
    .quotes(watch, at)
    .map((quote) => ({ ...quote, bound: lowerBound(watch, quote) }));
}

const round = (value: number, step: number): number => Math.round(value / step) * step;

/** Meta e teto sugeridos a partir do menor custo do primeiro dia, como no teste da regra. */
export function suggestLimits(trip: Trip, seed: string, today: Day): Limits {
  const watch = toWatch(trip, { target: 1, ceiling: 1 }, "pt");
  const now = startOf(today);
  const market = marketFor(seed, trip);
  let best = Infinity;
  for (let day = trip.departFrom; day <= trip.departTo; day += 1) {
    for (const offer of market.offers(watch, day, now)) {
      best = Math.min(best, sum(exactCost(watch, offer)));
    }
  }
  return {
    target: round((best * TARGET_PCT) / 100, 10),
    ceiling: round((best * CEILING_PCT) / 100, 10),
  };
}

export function run(watch: Watch, seed: string, today: Day, outages: readonly Outage[]): Check[] {
  return simulate({
    watch,
    seed,
    start: startOf(today),
    outages,
    market: marketFor(seed, watch),
  }).filter((step): step is Check => step.reading !== null && step.decision !== null);
}

/** Abre no primeiro aviso, que é onde a regra inteira aparece. */
export function openingCheck(checks: readonly Check[]): number {
  const alert = checks.findIndex((check) => check.reading.outcome === "alert");
  return alert >= 0 ? alert : checks.length - 1;
}
