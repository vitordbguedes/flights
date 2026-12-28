/**
 * O calendário de custo visto como terreno: uma fileira por dia de vigia, uma coluna por dia de ida.
 *
 * Cada fileira é o calendário que a demonstração leu naquele dia, o mesmo que a tela mostra quando a
 * linha do tempo para ali. Nada aqui é preço novo: só os números da simulação, arrumados em grade.
 */

import { calendarAt, startOf, type CalendarDay, type Check } from "../demo";
import { DAY, type Day, type Instant } from "../engine/dates";
import type { Watch } from "../engine/types";

export interface FareTable {
  departs: readonly Day[];
  /** Custo mínimo de cada dia de ida, uma fileira por dia de vigia até a leitura da tela. */
  rows: readonly (readonly number[])[];
  /** Quantos dias a vigia dura, do primeiro ao prazo. A maquete reserva espaço para todos. */
  days: number;
  /** Quando foi lido o calendário da última fileira. */
  readAt: Instant;
  /** A data escolhida na leitura da tela, ou a mais barata dela quando a leitura falhou. */
  pin: { column: number; depart: Day; total: number };
}

const toCosts = (departs: readonly Day[], calendar: readonly CalendarDay[]): number[] => {
  const byDay = new Map(calendar.map((day) => [day.depart, day.bound]));
  return departs.map((depart) => byDay.get(depart) ?? Number.NaN);
};

/** Última leitura com preço de cada dia de vigia; um dia sem leitura repete o calendário anterior. */
export function lastReadings(checks: readonly Check[], today: Day): Instant[] {
  const start = startOf(today);
  const last = checks.at(-1);
  if (!last) return [];
  const days = Math.floor((last.at - start) / DAY) + 1;
  const moments: (Instant | null)[] = Array.from({ length: days }, () => null);
  for (const check of checks) {
    if (check.reading.outcome === "blind") continue;
    moments[Math.floor((check.at - start) / DAY)] = check.at;
  }
  const first = moments.find((at) => at !== null) ?? start;
  let previous = first;
  return moments.map((at) => (previous = at ?? previous));
}

export function fareTable(
  watch: Watch,
  seed: string,
  today: Day,
  checks: readonly Check[],
  index: number,
  daily: readonly (readonly number[])[],
): FareTable {
  const departs = departDays(watch);
  const check = checks[Math.min(index, checks.length - 1)];
  if (!check) throw new Error("simulação sem leituras");
  const readAt = lastGoodAt(checks, index) ?? startOf(today);
  const frontDay = Math.max(0, Math.floor((check.at - startOf(today)) / DAY));
  const front = toCosts(departs, calendarAt(watch, seed, readAt));

  // Como no calendário: depois da confirmação, a data escolhida vale o custo exato.
  const { reading } = check;
  const chosen = reading.outcome === "blind" ? null : reading.depart;
  if (chosen !== null && reading.total !== null) {
    const column = departs.indexOf(chosen);
    if (column >= 0) front[column] = reading.total;
  }

  let column = chosen === null ? -1 : departs.indexOf(chosen);
  if (column < 0) column = cheapest(front);
  return {
    departs,
    rows: [...daily.slice(0, frontDay), front],
    days: Math.max(daily.length, frontDay + 1),
    readAt,
    pin: { column, depart: departs[column] ?? watch.departFrom, total: front[column] ?? 0 },
  };
}

/** Os calendários de cada dia de vigia, que não mudam enquanto a linha do tempo anda. */
export function dailyCosts(
  watch: Watch,
  seed: string,
  today: Day,
  checks: readonly Check[],
): number[][] {
  const departs = departDays(watch);
  return lastReadings(checks, today).map((at) => toCosts(departs, calendarAt(watch, seed, at)));
}

function departDays(watch: Watch): Day[] {
  const days: Day[] = [];
  for (let day = watch.departFrom; day <= watch.departTo; day += 1) days.push(day);
  return days;
}

function lastGoodAt(checks: readonly Check[], index: number): Instant | null {
  for (let i = Math.min(index, checks.length - 1); i >= 0; i -= 1) {
    const check = checks[i];
    if (check && check.reading.outcome !== "blind") return check.at;
  }
  return null;
}

function cheapest(costs: readonly number[]): number {
  let best = 0;
  costs.forEach((cost, i) => {
    if (cost < (costs[best] ?? Infinity)) best = i;
  });
  return best;
}
