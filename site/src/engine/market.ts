/** Par de `market.py`: o mercado simulado, com nível da ANAC e movimento calibrado. */

import { DAY, HOUR, parseDay, weekday, type Day, type Instant } from "./dates";
import { Rng } from "./rng";
import { MARKET, ROUTES, routeKey, type Route } from "./spec";
import type { Offer, Quote, Watch } from "./types";

const SLOT = MARKET.slot_hours * HOUR;
const PER_DAY = 24 / MARKET.slot_hours;
const TOP = MARKET.ladder.length - 1;
const jumps = MARKET.advance_purchase as Readonly<Record<string, number>>;

const roundHalfUp = (value: number): number => Math.floor(value + 0.5);
const clamp = (step: number): number => Math.min(TOP, Math.max(0, step));

/** Quantos degraus a campanha da companhia desloca o preço a cada momento. */
export class Campaign {
  readonly #rng: Rng;
  readonly #shifts: number[];
  readonly #origin = parseDay(MARKET.campaign.starts_on) * DAY;
  #onSale: boolean;

  constructor(key: string) {
    const { sale_days, normal_days } = MARKET.campaign;
    this.#rng = new Rng(key);
    this.#onSale = this.#rng.random() < sale_days / (sale_days + normal_days);
    this.#shifts = [this.#draw()];
  }

  #draw(): number {
    const steps = this.#onSale ? MARKET.campaign.sale_steps : MARKET.campaign.normal_steps;
    return steps[this.#rng.below(steps.length)] ?? 0;
  }

  shift(at: Instant): number {
    const slot = Math.max(0, Math.floor((at - this.#origin) / SLOT));
    while (this.#shifts.length <= slot) {
      const days = this.#onSale ? MARKET.campaign.sale_days : MARKET.campaign.normal_days;
      if (this.#rng.random() < 1 / (days * PER_DAY)) {
        this.#onSale = !this.#onSale;
        this.#shifts.push(this.#draw());
      } else {
        this.#shifts.push(this.#shifts.at(-1) ?? 0);
      }
    }
    return this.#shifts[slot] ?? 0;
  }
}

/** O caminho de preço de um voo: uma companhia, um sentido, um dia. */
class Itinerary {
  readonly #opensAt: Instant;
  readonly #prices: readonly number[];
  readonly #steps: readonly number[];
  readonly #campaign: Campaign;

  constructor(key: string, level: number, depart: Day, campaign: Campaign) {
    const rng = new Rng(key);
    const spread = MARKET.level_spread;
    const noise = 1 - spread + 2 * spread * rng.random();
    const factor = MARKET.weekday[weekday(depart)] ?? 1;
    this.#campaign = campaign;
    this.#opensAt = (depart - MARKET.sale_opens_days) * DAY;
    this.#prices = MARKET.ladder.map((step) => roundHalfUp(level * factor * noise * step));
    this.#steps = walk(rng);
  }

  price(at: Instant): number {
    const slot = Math.floor((at - this.#opensAt) / SLOT);
    const step = this.#steps[Math.min(this.#steps.length - 1, Math.max(0, slot))] ?? 0;
    return this.#prices[clamp(step + this.#campaign.shift(at))] ?? 0;
  }
}

function walk(rng: Rng): number[] {
  const shape = rng.random() + rng.random() + rng.random() - 1.5;
  let step = clamp(roundHalfUp(MARKET.start.mean + (MARKET.start.spread * shape) / 0.5));
  const path = [step];
  for (let slot = 1; slot < MARKET.sale_opens_days * PER_DAY; slot += 1) {
    const direction = move(MARKET.sale_opens_days - slot / PER_DAY, rng.random());
    if (direction !== 0) {
      const size = rng.random() < MARKET.one_step_share ? 1 : 2;
      step = clamp(step + direction * size);
    }
    path.push(step);
  }
  return path;
}

function move(daysLeft: number, draw: number): -1 | 0 | 1 {
  const jump = Number.isInteger(daysLeft) ? jumps[String(daysLeft)] : undefined;
  if (jump !== undefined) return draw < jump ? 1 : 0;
  const daily = MARKET.daily.find((item) => daysLeft > item.above_days);
  if (!daily) return 0;
  if (draw < daily.up / PER_DAY) return 1;
  return draw < (daily.up + daily.down) / PER_DAY ? -1 : 0;
}

export class Market {
  readonly #seed: string;
  readonly #route: Route;
  readonly #origin: string;
  readonly #destination: string;
  readonly #campaigns = new Map<string, Campaign>();
  readonly #flights = new Map<string, Itinerary>();
  readonly airlines: readonly string[];

  constructor(seed: string, origin: string, destination: string) {
    const key = routeKey(origin, destination);
    const route = ROUTES[key];
    if (!route) throw new Error(`rota fora da tabela: ${key}`);
    this.#seed = seed;
    this.#route = route;
    this.#origin = origin;
    this.#destination = destination;
    this.airlines = Object.keys(route.cias).sort();
    for (const code of this.airlines) {
      this.#campaigns.set(code, new Campaign(`${seed}|campanha|${key}|${code}`));
    }
  }

  #price(from: string, to: string, day: Day, iso: string, airline: string, at: Instant): number {
    const id = `${from}|${iso}|${airline}`;
    let flight = this.#flights.get(id);
    if (!flight) {
      const campaign = this.#campaigns.get(airline);
      const airlineLevel = this.#route.cias[airline]?.[1];
      if (!campaign || airlineLevel === undefined) throw new Error(`companhia fora da rota: ${id}`);
      const key = `${this.#seed}|${from}|${to}|${iso}|${airline}`;
      flight = new Itinerary(key, this.#route.tarifa * airlineLevel, day, campaign);
      this.#flights.set(id, flight);
    }
    return flight.price(at);
  }

  offers(watch: Watch, depart: Day, at: Instant): Offer[] {
    const comeback = watch.stayDays === null ? null : depart + watch.stayDays;
    const out = new Date(depart * DAY).toISOString().slice(0, 10);
    const back = comeback === null ? "" : new Date(comeback * DAY).toISOString().slice(0, 10);
    return this.airlines
      .filter((code) => watch.airlines.length === 0 || watch.airlines.includes(code))
      .map((airline) => {
        let fare = this.#price(this.#origin, this.#destination, depart, out, airline, at);
        if (comeback !== null) {
          fare += this.#price(this.#destination, this.#origin, comeback, back, airline, at);
        }
        return { depart, comeback, airline, fare };
      });
  }

  /** O que o calendário devolve: o menor preço de cada dia, sem dizer a companhia. */
  quotes(watch: Watch, at: Instant): Quote[] {
    const result: Quote[] = [];
    for (let depart = watch.departFrom; depart <= watch.departTo; depart += 1) {
      const fares = this.offers(watch, depart, at).map((offer) => offer.fare);
      if (fares.length === 0) continue;
      const comeback = watch.stayDays === null ? null : depart + watch.stayDays;
      result.push({ depart, comeback, fare: Math.min(...fares) });
    }
    return result;
  }
}
