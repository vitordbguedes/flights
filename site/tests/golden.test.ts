/** Os casos de `spec/golden` foram gravados pelo motor em Python. O do site precisa repetir. */

import { describe, expect, it } from "vitest";
import conference from "@spec/golden/conferencia.json";
import quota from "@spec/golden/cota.json";
import marketCases from "@spec/golden/mercado.json";
import messages from "@spec/golden/mensagens.json";
import ruleCases from "@spec/golden/regra.json";
import simulations from "@spec/golden/simulacao.json";
import draws from "@spec/golden/sorteio.json";
import { exactCost, lowerBound } from "../src/engine/cost";
import { DAY, formatDay, parseDay } from "../src/engine/dates";
import { Campaign, Market } from "../src/engine/market";
import { plan, type Load } from "../src/engine/planner";
import { Rng, hash32 } from "../src/engine/rng";
import { decide, needsDetail, stoppedBy, type Situation } from "../src/engine/rule";
import { simulate } from "../src/engine/simulation";
import { RULE, type Lang } from "../src/engine/spec";
import { compose } from "../src/engine/template";
import { sum, type Facts, type Watch } from "../src/engine/types";
import { verify } from "../src/engine/verify";

type Json = Record<string, unknown>;

const day = (value: unknown) => (typeof value === "string" ? parseDay(value) : null);
const instant = (value: unknown) => Date.parse(String(value));

const watchFrom = (raw: Json): Watch => ({
  ...(raw as unknown as Watch),
  departFrom: parseDay(String(raw.departFrom)),
  departTo: parseDay(String(raw.departTo)),
  buyBy: parseDay(String(raw.buyBy)),
});

const factsFrom = (raw: Json): Facts => ({
  ...(raw as unknown as Facts),
  depart: parseDay(String(raw.depart)),
  comeback: day(raw.comeback),
  lang: raw.lang as Lang,
});

describe("sorteio", () => {
  it.each(draws)("semente $key", ({ key, hash, values }) => {
    const rng = new Rng(key);
    expect(hash32(key)).toBe(hash);
    expect(values.map(() => rng.random())).toEqual(values);
  });
});

describe("mercado", () => {
  it.each(marketCases.markets)("preços da semente $seed", ({ seed, watch: raw, moments }) => {
    const watch = watchFrom(raw);
    const market = new Market(seed, watch.origin, watch.destination);
    for (const moment of moments) {
      const at = instant(moment.at);
      const quotes = market.quotes(watch, at);
      expect(quotes.map((quote) => quote.fare)).toEqual(moment.fares);
      expect(Math.min(...quotes.map((quote) => lowerBound(watch, quote)))).toBe(moment.bound);
      const offers = market.offers(watch, watch.departFrom, at);
      expect(
        offers.map((offer) => ({
          airline: offer.airline,
          fare: offer.fare,
          total: sum(exactCost(watch, offer)),
        })),
      ).toEqual(moment.firstDay);
    }
  });

  it("campanhas mudam nos mesmos dias", () => {
    const campaign = new Campaign(marketCases.campaign.key);
    const start = Date.parse("2026-09-01T12:17:00Z");
    expect(
      marketCases.campaign.shifts.map((_, index) => campaign.shift(start + index * DAY)),
    ).toEqual(marketCases.campaign.shifts);
  });
});

describe("regra", () => {
  it.each(ruleCases)("$name", ({ situation, decision: expected }) => {
    const decision = decide(situation as Situation, RULE);
    expect({
      ...decision,
      stoppedBy: stoppedBy(decision),
      needsDetail: needsDetail(decision),
    }).toEqual(expected);
  });
});

describe("cota", () => {
  it.each(quota)("$name", ({ now, loads, budget, turns }) => {
    const parsed = loads.map((load): Load => ({
      ...load,
      lastCheck: load.lastCheck === null ? null : instant(load.lastCheck),
    }));
    const result = plan(parsed, { ...budget, renewsAt: instant(budget.renewsAt) }, instant(now));
    expect(
      result.map((turn) => ({
        ...turn,
        nextAt: turn.nextAt === null ? null : Math.round(turn.nextAt / 1000),
      })),
    ).toEqual(turns);
  });
});

describe("mensagens", () => {
  it.each(messages)("$name", ({ facts, message }) => {
    expect(compose(factsFrom(facts))).toEqual(message);
  });
});

describe("conferência da frase", () => {
  it.each(conference)("$text", ({ text, facts, ok, marks }) => {
    expect(verify(text, factsFrom(facts))).toEqual({ ok, marks });
  });
});

describe("simulação completa", () => {
  it.each(simulations)("$name", ({ seed, start, watch, outages, steps }) => {
    const result = simulate({
      watch: watchFrom(watch),
      seed,
      start: instant(start),
      outages: (outages as string[][]).map(([from, to]) => ({
        from: instant(from),
        to: instant(to),
      })),
    });
    const compact = result.map((step) => ({
      at: new Date(step.at).toISOString().replace(".000Z", "Z"),
      turn: step.turn,
      used: step.used,
      messages: Number(step.facts !== null) + Number(step.health !== null),
      reading: step.reading && {
        ...Object.fromEntries(Object.entries(step.reading).filter(([, value]) => value !== null)),
        at: new Date(step.reading.at).toISOString().replace(".000Z", "Z"),
        ...(step.reading.depart !== null && { depart: formatDay(step.reading.depart) }),
        ...(step.reading.comeback !== null && { comeback: formatDay(step.reading.comeback) }),
      },
    }));
    expect(compact).toEqual(steps);
  });
});
