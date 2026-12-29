/** A viagem da pessoa passa pela mesma regra, com os preços dela e não com os do simulador. */

import { describe, expect, it } from "vitest";
import { DAY, HOUR, parseDay } from "../src/engine/dates";
import {
  averageFare,
  blankTrip,
  exampleState,
  judge,
  looksOf,
  parseState,
  reminderFile,
  searchUrl,
  tableFile,
  type Entry,
  type OwnState,
  type OwnTrip,
} from "../src/own";

const TODAY = parseDay("2027-01-10");
const NOON = TODAY * DAY + 15 * HOUR;

const TRIP: OwnTrip = {
  ...blankTrip(TODAY),
  origin: "Recife",
  destination: "Lisboa",
  bags: 1,
  target: 900,
  ceiling: 1200,
};

const entry = (days: number, fare: number, more: Partial<Entry> = {}): Entry => ({
  ...{ id: `${days}-${fare}`, at: NOON + days * DAY, depart: TRIP.departFrom },
  ...{ airline: "TAP", fare, bag: 100 },
  ...more,
});

const verdictOf = (entries: Entry[], trip: Partial<OwnTrip> = {}) => {
  const state: OwnState = { trip: { ...TRIP, ...trip }, entries };
  const last = Math.max(NOON, ...entries.map((item) => item.at));
  const verdict = judge(state, "pt", last);
  if (!verdict) throw new Error("sem decisão");
  return verdict;
};

describe("own trip", () => {
  it("adds the bag of both legs before comparing with the target", () => {
    const [check] = verdictOf([entry(0, 750)]).checks;
    expect(check?.reading.total).toBe(950);
    expect(check?.reading.outcome).toBe("silence");
    expect(verdictOf([entry(0, 700)]).checks[0]?.reading.outcome).toBe("alert");
  });

  it("charges one leg on a one-way trip", () => {
    expect(verdictOf([entry(0, 750)], { stayDays: null }).checks[0]?.reading.total).toBe(850);
  });

  it("suggests the limits from the first price", () => {
    const open = { target: null, ceiling: null };
    const { limits } = verdictOf([entry(0, 800), entry(1, 500)], open);
    expect(limits).toEqual({ target: 900, ceiling: 1200 });
  });

  it("does not repeat an alert that brings nothing new", () => {
    const outcomes = verdictOf([entry(0, 700), entry(1, 698), entry(2, 600)]).checks.map(
      ({ reading }) => reading.outcome,
    );
    expect(outcomes).toEqual(["alert", "silence", "alert"]);
  });

  it("calls a rare price above the target only after twelve looks", () => {
    const usual = Array.from({ length: 12 }, (_, i) => entry(i, 900 + (i % 3)));
    expect(verdictOf(usual.slice(0, 11)).toRare).toBe(1);
    const verdict = verdictOf([...usual, entry(12, 800)]);
    expect(verdict.checks.at(-1)?.facts?.kind).toBe("low");
  });

  it("says the highest cost that becomes an alert, and it does", () => {
    const seen = [entry(0, 700), entry(1, 760)];
    const { callsAt } = verdictOf(seen);
    if (callsAt === null) throw new Error("sem fronteira");
    const next = (total: number) =>
      verdictOf([...seen, entry(2, total - 200)]).checks.at(-1)?.reading.outcome;
    expect(next(callsAt)).toBe("alert");
    expect(next(callsAt + 1)).toBe("silence");
  });

  it("joins prices of the same look and ignores dates outside the window", () => {
    const state: OwnState = {
      trip: TRIP,
      entries: [
        entry(0, 700),
        entry(0, 650, { id: "b", at: NOON + HOUR / 2 }),
        entry(0, 100, { id: "c", depart: TRIP.departTo + 1 }),
      ],
    };
    const looks = looksOf(state);
    expect(looks).toHaveLength(1);
    expect(looks[0]?.best.fare).toBe(650);
  });

  it("knows the average fare only on routes in the ANAC data", () => {
    expect(averageFare(TRIP)).toBeNull();
    expect(averageFare({ ...TRIP, origin: "sao paulo", destination: "Recife" })).toBeGreaterThan(0);
  });

  it("opens the example on an alert, with dates in the past", () => {
    const state = exampleState(TODAY, NOON);
    const verdict = judge(state, "pt", NOON);
    expect(verdict?.checks.at(-1)?.facts?.kind).toBe("target");
    expect(state.entries.every((item) => item.at <= NOON)).toBe(true);
  });
});

describe("files and storage", () => {
  it("fills the search with the dates of the trip", () => {
    const query = new URL(searchUrl(TRIP, parseDay("2027-03-01"))).searchParams.get("q");
    expect(query).toBe("Flights from Recife to Lisboa on 2027-03-01 through 2027-03-06");
  });

  it("reminds once a day until the deadline, in lines the calendar accepts", () => {
    const file = reminderFile(TRIP, NOON, "Olhar passagem: Recife, Lisboa", "a\nb; ç".repeat(30));
    expect(file).toContain(`COUNT=${TRIP.buyBy - TODAY}`);
    expect(file).toContain("SUMMARY:Olhar passagem: Recife\\, Lisboa");
    const sizes = file.split("\r\n").map((line) => new TextEncoder().encode(line).length);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(75);
  });

  it("keeps typed text from becoming a formula in the spreadsheet", () => {
    const { checks } = verdictOf([entry(0, 700, { airline: '=HYPERLINK("x")' })]);
    expect(tableFile(TRIP, checks, ["a"])).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it("reads back what it saved and refuses anything else", () => {
    const state: OwnState = { trip: TRIP, entries: [entry(0, 700)] };
    expect(parseState(JSON.stringify(state))).toEqual(state);
    expect(parseState("{")).toBeNull();
    expect(parseState('{"trip":{},"entries":[]}')).toBeNull();
    expect(
      parseState(JSON.stringify({ ...state, entries: [{ ...entry(0, 1), fare: "1" }] })),
    ).toBeNull();
  });
});
