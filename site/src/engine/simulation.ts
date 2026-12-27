/** Par de `agent.py` e `simulation.py`: uma vigia inteira, do primeiro dia ao prazo. */

import { exactCost, lowerBound } from "./cost";
import { DAY, HOUR, dayOf, parts, type Day, type Instant } from "./dates";
import { Market } from "./market";
import { plan, type Budget, type Turn } from "./planner";
import { Rng } from "./rng";
import { decide, dropLimit, needsDetail, stoppedBy, type LastAlert, type Situation } from "./rule";
import { AIRLINES, INTERVALS, RULE, cityName, type RuleParams } from "./spec";
import {
  sum,
  type Alert,
  type Decision,
  type Facts,
  type Offer,
  type Quote,
  type Reading,
  type Watch,
} from "./types";

export const QUOTA = 250;
export const RESERVE = 25;
export const BLIND_AFTER_HOURS = 24;

export interface HealthEvent {
  kind: "blind" | "recovered";
  hours: number;
}

export interface Step {
  at: Instant;
  turn: Turn["reason"];
  reading: Reading | null;
  decision: Decision | null;
  facts: Facts | null;
  health: HealthEvent | null;
  used: number;
}

export interface Outage {
  from: Instant;
  to: Instant;
}

/** Intervalos sorteados entre os que o GitHub Actions entregou de fato à versão 1. */
export function wakeTimes(seed: string, start: Instant, until: Instant): Instant[] {
  const rng = new Rng(`${seed}|cadencia`);
  const moments: Instant[] = [];
  let now = start;
  while (now <= until) {
    moments.push(now);
    now += Math.round((INTERVALS[rng.below(INTERVALS.length)] ?? 9) * 60) * 60_000;
  }
  return moments;
}

export interface SimulationInput {
  watch: Watch;
  seed: string;
  start: Instant;
  outages?: readonly Outage[];
  params?: RuleParams;
  /** Um mercado já montado para a mesma semente e rota. */
  market?: Market;
}

export function simulate(input: SimulationInput): Step[] {
  const watcher = new Watcher(input);
  const until = (input.watch.buyBy + 1) * DAY - 60_000;
  return wakeTimes(input.seed, input.start, until).map((now) => watcher.wake(now));
}

/** A cota começa cheia no primeiro dia, para a simulação caber em um ciclo só. */
function renewal(start: Instant): Instant {
  const { year, month, day } = parts(dayOf(start));
  return Date.UTC(year, month, Math.min(day, 28));
}

class Watcher {
  readonly #watch: Watch;
  readonly #market: Market;
  readonly #params: RuleParams;
  readonly #outages: readonly Outage[];
  readonly #start: Instant;
  readonly #renewsAt: Instant;
  readonly #history: number[] = [];
  #used = 0;
  #lastCheck: Instant | null = null;
  #lastSuccess: Instant | null = null;
  #warnedBlind = false;
  #alert: Alert | null = null;
  #peak = 0;
  #deadlineSent = false;

  constructor({ watch, seed, start, outages = [], params = RULE, market }: SimulationInput) {
    this.#watch = watch;
    this.#market = market ?? new Market(seed, watch.origin, watch.destination);
    this.#params = params;
    this.#outages = outages;
    this.#start = start;
    this.#renewsAt = renewal(start);
  }

  wake(now: Instant): Step {
    const budget: Budget = {
      quota: QUOTA,
      reserve: RESERVE,
      used: this.#used,
      renewsAt: this.#renewsAt,
    };
    const load = { id: "vigia", cost: 1, lastCheck: this.#lastCheck, weight: 1 };
    const [turn] = plan([load], budget, now);
    if (!turn?.due) {
      const health = turn?.reason === "no_budget" ? this.#pulse(false, now) : null;
      return this.#step(now, turn?.reason ?? "wait", { health });
    }
    this.#lastCheck = now;
    return this.#check(now, turn.reason);
  }

  #step(now: Instant, turn: Turn["reason"], found: Partial<Step>): Step {
    const empty = { reading: null, decision: null, facts: null, health: null };
    return { at: now, turn, ...empty, ...found, used: this.#used };
  }

  #check(now: Instant, turn: Turn["reason"]): Step {
    if (this.#outages.some((outage) => outage.from <= now && now < outage.to)) {
      const decision = decide(this.#situation(null, false, now), this.#params);
      const reading: Reading = {
        ...{ at: now, outcome: "blind", bound: null, total: null, fare: null },
        ...{ depart: null, comeback: null, airline: null, kind: null },
        ...{ stoppedBy: "reading", cause: "network", searches: 0 },
      };
      return this.#step(now, turn, { reading, decision, health: this.#pulse(false, now) });
    }
    const before = this.#used;
    const ranked = this.#scan(now);
    const [cheapest] = ranked;
    if (!cheapest) throw new Error("janela sem datas");

    let decision = decide(this.#situation(cheapest.bound, false, now), this.#params);
    const offer = needsDetail(decision) ? this.#confirm(ranked, now) : null;
    const total = offer ? sum(exactCost(this.#watch, offer)) : null;
    if (total !== null) decision = decide(this.#situation(total, true, now), this.#params);

    const chosen: Quote = offer ?? cheapest.quote;
    const reading: Reading = {
      at: now,
      outcome: decision.outcome,
      bound: cheapest.bound,
      total,
      fare: chosen.fare,
      depart: chosen.depart,
      comeback: chosen.comeback,
      airline: offer?.airline ?? null,
      kind: decision.kind,
      stoppedBy: stoppedBy(decision),
      cause: null,
      searches: this.#used - before,
    };
    const health = this.#pulse(true, now);
    this.#lastSuccess = now;
    const facts = decision.outcome === "alert" && offer ? this.#notify(decision, offer, now) : null;
    this.#history.push(cheapest.bound);
    if (!facts) this.#peak = Math.max(this.#peak, cheapest.bound);
    return this.#step(now, turn, { reading, decision, facts, health });
  }

  #scan(now: Instant): { quote: Quote; bound: number }[] {
    this.#used += 1;
    const { weekdays } = this.#watch;
    return this.#market
      .quotes(this.#watch, now)
      .filter(
        ({ depart }) => weekdays.length === 0 || weekdays.includes((((depart + 3) % 7) + 7) % 7),
      )
      .map((quote) => ({ quote, bound: lowerBound(this.#watch, quote) }))
      .sort((a, b) => a.bound - b.bound || a.quote.depart - b.quote.depart);
  }

  /** Busca o custo exato do melhor dia. Olha o segundo só se ele ainda puder ganhar. */
  #confirm(ranked: readonly { quote: Quote; bound: number }[], now: Instant): Offer | null {
    let best: { offer: Offer; total: number } | null = null;
    for (const { quote, bound } of ranked.slice(0, this.#params.maxDetailsPerCheck)) {
      if (best && best.total <= bound) break;
      if (QUOTA - this.#used < 1) break;
      this.#used += 1;
      for (const offer of this.#market.offers(this.#watch, quote.depart, now)) {
        const total = sum(exactCost(this.#watch, offer));
        if (!best || total < best.total) best = { offer, total };
      }
    }
    return best?.offer ?? null;
  }

  #situation(total: number | null, exact: boolean, now: Instant): Situation {
    return {
      total,
      exact,
      target: this.#watch.target,
      ceiling: this.#watch.ceiling,
      daysLeft: this.#daysLeft(now),
      history: this.#history,
      lastAlert: this.#lastAlert(now),
      deadlineSent: this.#deadlineSent,
    };
  }

  #daysLeft(now: Instant): Day {
    return this.#watch.buyBy - dayOf(now);
  }

  #lastAlert(now: Instant): LastAlert | null {
    if (!this.#alert) return null;
    return {
      total: this.#alert.total,
      kind: this.#alert.kind,
      hoursAgo: (now - this.#alert.at) / HOUR,
      peakSince: this.#peak === 0 ? this.#alert.total : this.#peak,
    };
  }

  #notify(decision: Decision, offer: Offer, now: Instant): Facts | null {
    if (!decision.kind) return null;
    const { watch, params } = { watch: this.#watch, params: this.#params };
    const cost = exactCost(watch, offer);
    const total = sum(cost);
    const previous = this.#alert?.total ?? null;
    const facts: Facts = {
      kind: decision.kind,
      lang: watch.lang,
      origin: cityName(watch.origin),
      destination: cityName(watch.destination),
      depart: offer.depart,
      comeback: offer.comeback,
      airline: AIRLINES[offer.airline] ?? offer.airline,
      cost,
      target: watch.target,
      ceiling: watch.ceiling,
      daysLeft: this.#daysLeft(now),
      readings: this.#history.length,
      lastAlert: previous,
      returned: previous !== null && dropLimit(previous, params) < total && total <= previous,
    };
    this.#alert = {
      at: now,
      kind: decision.kind,
      total,
      depart: offer.depart,
      comeback: offer.comeback,
      airline: offer.airline,
    };
    this.#peak = 0;
    this.#deadlineSent ||= decision.kind === "deadline";
    return facts;
  }

  #pulse(readNow: boolean, now: Instant): HealthEvent | null {
    const hours = (now - (this.#lastSuccess ?? this.#start)) / HOUR;
    if (readNow) {
      if (!this.#warnedBlind) return null;
      this.#warnedBlind = false;
      return { kind: "recovered", hours: Math.floor(hours) };
    }
    if (hours < BLIND_AFTER_HOURS || this.#warnedBlind) return null;
    this.#warnedBlind = true;
    return { kind: "blind", hours: Math.floor(hours) };
  }
}
