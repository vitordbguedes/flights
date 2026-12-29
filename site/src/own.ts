/** A viagem de quem acessa, com os preços que a pessoa encontrou. Nada aqui é simulado. */

import {
  calendarAt,
  defaultTrip,
  marketFor,
  openingCheck,
  run,
  suggestLimits,
  toWatch,
  type Check,
} from "./demo";
import { bagFee, exactCost } from "./engine/cost";
import { DAY, HOUR, formatDay, type Day, type Instant } from "./engine/dates";
import { decide, stoppedBy, type LastAlert, type Situation } from "./engine/rule";
import { AIRLINES, CITIES, RULE, ROUTES, hasRoute, routeKey, type Lang } from "./engine/spec";
import { sum, type Cost, type Facts } from "./engine/types";
import { localDay } from "./format";
import { seedFor } from "./seeds";

export const OTHER = "outra";

export interface OwnTrip {
  origin: string;
  destination: string;
  departFrom: Day;
  departTo: Day;
  /** Dias entre ida e volta; null é só ida. */
  stayDays: number | null;
  buyBy: Day;
  bags: number;
  /** null: sugerido a partir do primeiro preço. */
  target: number | null;
  ceiling: number | null;
}

export interface Entry {
  id: string;
  at: Instant;
  depart: Day;
  /** Código de uma companhia conhecida ou o nome que a pessoa escreveu. */
  airline: string;
  /** Tarifa total da viagem, sem mala. */
  fare: number;
  /** Valor de uma mala em um trecho. */
  bag: number;
}

export interface OwnState {
  trip: OwnTrip;
  entries: readonly Entry[];
}

/** Preços vistos com menos de uma hora de diferença são a mesma olhada: vale o menor. */
const SAME_LOOK = HOUR;
const TARGET_PCT = 90;
const CEILING_PCT = 120;
const LEAD_DAYS = 45;
const WINDOW_DAYS = 14;

export const blankTrip = (today: Day): OwnTrip => ({
  origin: "",
  destination: "",
  departFrom: today + LEAD_DAYS,
  departTo: today + LEAD_DAYS + WINDOW_DAYS - 1,
  stayDays: 5,
  buyBy: today + LEAD_DAYS - WINDOW_DAYS,
  bags: 1,
  target: null,
  ceiling: null,
});

export const airlineName = (code: string): string => AIRLINES[code] ?? code;

export const suggestedBag = (airline: string): number => bagFee(airline);

const legsOf = (trip: OwnTrip): number => (trip.stayDays === null ? 1 : 2);

export const costOf = (trip: OwnTrip, entry: Entry): Cost => ({
  fare: entry.fare,
  bags: entry.bag * trip.bags * legsOf(trip),
  seat: 0,
  credit: 0,
});

export const totalOf = (trip: OwnTrip, entry: Entry): number => sum(costOf(trip, entry));

export interface Look {
  at: Instant;
  best: Entry;
  entries: readonly Entry[];
}

export const inWindow = (trip: OwnTrip, entry: Entry): boolean =>
  entry.depart >= trip.departFrom && entry.depart <= trip.departTo;

/** Junta os preços da mesma olhada, na ordem em que foram vistos. */
export function looksOf({ trip, entries }: OwnState): Look[] {
  const looks: { at: Instant; best: Entry; entries: Entry[] }[] = [];
  for (const entry of entries.filter((item) => inWindow(trip, item)).sort((a, b) => a.at - b.at)) {
    const last = looks[looks.length - 1];
    if (last && entry.at - last.at < SAME_LOOK) {
      last.entries.push(entry);
      if (totalOf(trip, entry) < totalOf(trip, last.best)) last.best = entry;
    } else {
      looks.push({ at: entry.at, best: entry, entries: [entry] });
    }
  }
  return looks;
}

const tens = (value: number): number => Math.max(10, Math.round(value / 10) * 10);

/** Meta e teto que valem: os da pessoa ou os sugeridos a partir do primeiro preço. */
export function limitsOf(state: OwnState): { target: number; ceiling: number } | null {
  const [first] = looksOf(state);
  const base = first ? totalOf(state.trip, first.best) : null;
  const { target, ceiling } = state.trip;
  const goal = target ?? (base === null ? null : tens((base * TARGET_PCT) / 100));
  const top = ceiling ?? (base === null ? null : tens((base * CEILING_PCT) / 100));
  if (goal === null || top === null) return null;
  return { target: goal, ceiling: Math.max(goal, top) };
}

export interface Verdict {
  checks: readonly Check[];
  limits: { target: number; ceiling: number };
  /** Maior custo que vira aviso na próxima olhada; null se nenhum couber nas travas. */
  callsAt: number | null;
  /** Olhadas que faltam para ele reconhecer um preço raro. */
  toRare: number;
  daysLeft: number;
}

/** Passa cada olhada pelas mesmas cinco travas do agente, na ordem em que aconteceram. */
export function judge(state: OwnState, lang: Lang, now: Instant): Verdict | null {
  const limits = limitsOf(state);
  const looks = looksOf(state);
  if (!limits || looks.length === 0) return null;
  const { trip } = state;
  const history: number[] = [];
  let alert: { at: Instant; total: number; kind: LastAlert["kind"] } | null = null;
  let peak = 0;
  let deadlineSent = false;

  const situation = (total: number, at: Instant): Situation => ({
    total,
    exact: true,
    ...limits,
    daysLeft: trip.buyBy - localDay(at),
    history,
    lastAlert: alert && {
      total: alert.total,
      kind: alert.kind,
      hoursAgo: (at - alert.at) / HOUR,
      peakSince: peak === 0 ? alert.total : peak,
    },
    deadlineSent,
  });

  const checks = looks.map(({ at, best }): Check => {
    const cost = costOf(trip, best);
    const total = sum(cost);
    const decision = decide(situation(total, at), RULE);
    const comeback = trip.stayDays === null ? null : best.depart + trip.stayDays;
    const { kind, outcome } = decision;
    const previous = alert?.total ?? null;
    let facts: Facts | null = null;
    if (outcome === "alert" && kind) {
      facts = {
        kind,
        lang,
        origin: trip.origin,
        destination: trip.destination,
        depart: best.depart,
        comeback,
        airline: airlineName(best.airline),
        cost,
        ...limits,
        daysLeft: trip.buyBy - localDay(at),
        readings: history.length,
        lastAlert: previous,
        returned:
          previous !== null &&
          total <= previous &&
          total > Math.floor((previous * (100 - RULE.minDropPct)) / 100),
      };
      alert = { at, total, kind };
      peak = 0;
      deadlineSent ||= kind === "deadline";
    } else {
      peak = Math.max(peak, total);
    }
    history.push(total);
    return {
      at,
      turn: "due",
      decision,
      facts,
      health: null,
      used: 0,
      reading: {
        at,
        outcome,
        bound: total,
        total,
        fare: best.fare,
        depart: best.depart,
        comeback,
        airline: best.airline,
        kind,
        stoppedBy: stoppedBy(decision),
        cause: null,
        searches: 0,
      },
    };
  });

  const last = checks[checks.length - 1]?.at ?? now;
  const next = Math.max(now, last + DAY);
  const calls = (total: number): boolean =>
    decide(situation(total, next), RULE).outcome === "alert";
  let callsAt: number | null = null;
  // As travas só ficam mais fáceis quando o custo cai: basta procurar a fronteira.
  if (calls(1)) {
    let low = 1;
    let high = limits.ceiling;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (calls(middle)) low = middle;
      else high = middle - 1;
    }
    callsAt = low;
  }
  return {
    checks,
    limits,
    callsAt,
    toRare: Math.max(0, RULE.lowMinReadings - history.length),
    daysLeft: trip.buyBy - localDay(now),
  };
}

const plain = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

const CODE_BY_NAME = new Map(Object.entries(CITIES).map(([code, name]) => [plain(name), code]));

/** Código da cidade, quando ela está na base da ANAC. */
export const cityCode = (name: string): string | null => CODE_BY_NAME.get(plain(name)) ?? null;

/** Tarifa média vendida na rota, por trecho, segundo a ANAC. */
export function averageFare(trip: OwnTrip): number | null {
  const [from, to] = [cityCode(trip.origin), cityCode(trip.destination)];
  if (!from || !to || from === to || !hasRoute(from, to)) return null;
  return ROUTES[routeKey(from, to)]?.tarifa ?? null;
}

export const isReady = (trip: OwnTrip): boolean =>
  trip.origin.trim() !== "" &&
  trip.destination.trim() !== "" &&
  plain(trip.origin) !== plain(trip.destination);

/** Busca do Google Flights já preenchida, em reais. */
export function searchUrl(trip: OwnTrip, depart: Day): string {
  const back =
    trip.stayDays === null ? " one way" : ` through ${formatDay(depart + trip.stayDays)}`;
  const query = `Flights from ${trip.origin} to ${trip.destination} on ${formatDay(depart)}${back}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q: query, curr: "BRL" }).toString()}`;
}

const escapeIcs = (text: string): string => text.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");

/** Linhas de até 75 bytes, como o formato de agenda pede. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  let size = 0;
  let folded = "";
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 74) {
      folded += "\r\n ";
      size = 1;
    }
    folded += char;
    size += bytes;
  }
  return folded;
}

/** Um evento por dia até o prazo: é o que faz a vigia continuar sem servidor. */
export function reminderFile(trip: OwnTrip, now: Instant, title: string, text: string): string {
  const stamp = (at: Instant): string =>
    new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const start = Math.ceil((now + DAY) / HOUR) * HOUR;
  const days = Math.max(1, trip.buyBy - localDay(start) + 1);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FlightS//PT",
    "BEGIN:VEVENT",
    `UID:flights-${now}@flights`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(start + HOUR / 4)}`,
    `RRULE:FREQ=DAILY;COUNT=${days}`,
    `SUMMARY:${escapeIcs(title)}`,
    `DESCRIPTION:${escapeIcs(text)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(foldLine)
    .join("\r\n");
}

/** Texto digitado pela pessoa vai para uma planilha: aspas e fórmulas precisam ser neutralizadas. */
const cell = (value: string | number): string => {
  if (typeof value === "number") return String(value);
  const safe = /^[=+\-@\t]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
};

export function tableFile(
  trip: OwnTrip,
  checks: readonly Check[],
  head: readonly string[],
): string {
  const rows = checks.map((check) => [
    new Date(check.at).toISOString(),
    check.reading.depart === null ? "" : formatDay(check.reading.depart),
    airlineName(check.reading.airline ?? ""),
    check.reading.fare ?? 0,
    (check.reading.total ?? 0) - (check.reading.fare ?? 0),
    check.reading.total ?? 0,
    check.reading.outcome,
  ]);
  const route = [trip.origin, trip.destination];
  return [[...head], ...rows.map((row) => [...route, ...row])]
    .map((row) => row.map(cell).join(";"))
    .join("\r\n");
}

const STORAGE_KEY = "flights-minha-viagem";

const isDay = (value: unknown): value is number => Number.isInteger(value);
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** O que está guardado pode ser de outra versão ou ter sido editado: só passa o que faz sentido. */
export function parseState(text: string | null): OwnState | null {
  if (!text) return null;
  try {
    const { trip, entries } = JSON.parse(text) as { trip: OwnTrip; entries: Entry[] };
    const goodTrip =
      typeof trip.origin === "string" &&
      typeof trip.destination === "string" &&
      [trip.departFrom, trip.departTo, trip.buyBy, trip.bags].every(isDay) &&
      (trip.stayDays === null || isDay(trip.stayDays)) &&
      (trip.target === null || isAmount(trip.target)) &&
      (trip.ceiling === null || isAmount(trip.ceiling));
    const goodEntries = entries.every(
      (entry) =>
        typeof entry.id === "string" &&
        typeof entry.airline === "string" &&
        [entry.at, entry.fare, entry.bag].every(isAmount) &&
        isDay(entry.depart),
    );
    return goodTrip && goodEntries ? { trip, entries } : null;
  } catch {
    return null;
  }
}

export function loadState(): OwnState | null {
  try {
    return parseState(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Devolve false quando o navegador não deixa guardar. */
export function saveState(state: OwnState | null): boolean {
  try {
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

const EXAMPLE_LOOKS = 16;

/** Exemplo simulado: a vigia da demonstração, puxada para trás para terminar agora em um aviso. */
export function exampleState(today: Day, now: Instant): OwnState {
  const seed = seedFor(today);
  const trip = defaultTrip(today);
  const limits = suggestLimits(trip, seed, today);
  const watch = toWatch(trip, limits, "pt");
  const all = run(watch, seed, today, []);
  const story = all.slice(0, openingCheck(all) + 1);
  const step = Math.max(1, Math.ceil(story.length / EXAMPLE_LOOKS));
  const kept = story.filter((_, i) => (story.length - 1 - i) % step === 0);
  const last = kept[kept.length - 1]?.at ?? now;
  const back = Math.max(0, Math.ceil((last - now) / DAY));
  const entries = kept.flatMap(({ at }, i): Entry[] => {
    const [day] = calendarAt(watch, seed, at).sort((a, b) => a.bound - b.bound);
    if (!day) return [];
    const [offer] = marketFor(seed, trip)
      .offers(watch, day.depart, at)
      .sort((a, b) => sum(exactCost(watch, a)) - sum(exactCost(watch, b)));
    if (!offer) return [];
    const { airline, fare } = offer;
    return [
      {
        id: `exemplo-${i}`,
        at: at - back * DAY,
        depart: day.depart - back,
        airline,
        fare,
        bag: bagFee(airline),
      },
    ];
  });
  return {
    trip: {
      origin: CITIES[trip.origin] ?? trip.origin,
      destination: CITIES[trip.destination] ?? trip.destination,
      departFrom: trip.departFrom - back,
      departTo: trip.departTo - back,
      stayDays: trip.stayDays,
      buyBy: trip.buyBy - back,
      bags: trip.bags,
      ...limits,
    },
    entries,
  };
}
