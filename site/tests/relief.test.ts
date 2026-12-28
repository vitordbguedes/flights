/** A maquete da abertura precisa mostrar os mesmos números do calendário, sem inventar nenhum. */

import { describe, expect, it } from "vitest";
import { calendarAt, defaultTrip, openingCheck, run, suggestLimits, toWatch } from "../src/demo";
import { DAY, parseDay } from "../src/engine/dates";
import { dailyCosts, fareTable, lastReadings } from "../src/relief/fares";
import {
  columns,
  heightOf,
  levelsFor,
  plot,
  rows,
  surface,
  toSheet,
  waterLines,
} from "../src/relief/terrain";

const today = parseDay("2026-12-28");
// Semente fixa: a da página muda quando a tabela de sementes é refeita.
const seed = "demo-8";
const trip = defaultTrip(today);
const watch = toWatch(trip, suggestLimits(trip, seed, today), "pt");
const checks = run(watch, seed, today, []);
const index = openingCheck(checks);
const daily = dailyCosts(watch, seed, today, checks);
const table = fareTable(watch, seed, today, checks, index, daily);
const domain = { low: 400, high: 1200 };

const lastGood = (upTo: number) =>
  checks.slice(0, upTo + 1).findLast((check) => check.reading.outcome !== "blind");

describe("fare table", () => {
  it("has one row per day watched, up to the reading on screen", () => {
    const start = checks[0]?.at ?? 0;
    const shown = checks[index]?.at ?? 0;
    expect(daily.length).toBe(table.days);
    expect(table.rows.length).toBe(Math.floor((shown - start) / DAY) + 1);
    expect(table.departs.length).toBe(trip.departTo - trip.departFrom + 1);
  });

  it("puts the calendar shown below on the front row", () => {
    const reading = checks[index]?.reading;
    const at = lastGood(index)?.at ?? 0;
    const calendar = calendarAt(watch, seed, at);
    const front = table.rows.at(-1) ?? [];
    calendar.forEach((day, column) => {
      const expected = day.depart === reading?.depart ? (reading.total ?? day.bound) : day.bound;
      expect(front[column]).toBe(expected);
    });
    expect(table.readAt).toBe(at);
  });

  it("pins the date chosen in that reading, at its cost", () => {
    const reading = checks[index]?.reading;
    expect(table.pin.depart).toBe(reading?.depart);
    expect(table.pin.total).toBe(reading?.total);
  });

  it("reads each earlier day from the last calendar of that day", () => {
    const moments = lastReadings(checks, today);
    const day = 5;
    const at = moments[day] ?? 0;
    expect(daily[day]).toEqual(calendarAt(watch, seed, at).map((quote) => quote.bound));
    expect(table.rows[day]).toEqual(daily[day]);
  });

  it("repeats the last calendar on a day without readings", () => {
    const from = (checks[20]?.at ?? 0) + 1;
    const cut = run(watch, seed, today, [{ from, to: from + 3 * DAY }]);
    const moments = lastReadings(cut, today);
    const blindDay = Math.floor((from + 1.5 * DAY - (cut[0]?.at ?? 0)) / DAY);
    expect(moments[blindDay]).toBe(moments[blindDay - 1]);
  });
});

describe("terrain", () => {
  const grid = { columns: table.departs.length, rows: table.days };
  const front = table.rows.length - 1;
  const heights = surface(table.rows, grid, domain, front);

  it("keeps the exact cost at each grid node", () => {
    const column = 7;
    const row = 3;
    const { x, y } = toSheet(grid, column, row);
    // O nó cai entre células; a vizinha mais próxima fica a menos de meia célula dele.
    const cell = Math.round(y - 0.5) * columns + Math.round(x - 0.5);
    const cost = table.rows[row]?.[column] ?? 0;
    expect(heights[cell]).toBeCloseTo(heightOf(cost, domain), 1);
  });

  it("leaves the days not read yet flat", () => {
    const early = surface(table.rows, grid, domain, 2);
    const behind = toSheet(grid, 10, 1);
    const ahead = toSheet(grid, 10, 10);
    expect(early[Math.floor(behind.y) * columns + Math.floor(behind.x)]).toBeGreaterThanOrEqual(0);
    expect(early[Math.floor(ahead.y) * columns + Math.floor(ahead.x)]).toBe(-1);
    expect(heights[0]).toBe(-1);
    expect(heights[(rows - 1) * columns + plot.left + 5]).toBe(-1);
  });

  it("only floods where some cost fits the target", () => {
    const costs = table.rows.flat();
    const lowest = Math.min(...costs);
    expect(waterLines(heights, heightOf(lowest - 10, domain))).toEqual([]);
    expect(waterLines(heights, heightOf(lowest + 30, domain)).length).toBeGreaterThan(0);
  });

  it("puts a contour exactly on the target", () => {
    expect(levelsFor(0.42)).toContain(0.42);
    expect(levelsFor(0.42)[0]).toBe(0);
    expect(levelsFor(1.3)).not.toContain(1.3);
  });
});
