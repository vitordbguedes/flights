/** Os exemplos do conferente precisam dar, em cada idioma, o mesmo veredito do português. */

import { describe, expect, it } from "vitest";
import { parseDay } from "../src/engine/dates";
import { AIRLINES, LANGUAGES } from "../src/engine/spec";
import { fill, money } from "../src/engine/template";
import { sum, type Facts } from "../src/engine/types";
import { verify, type MarkKind } from "../src/engine/verify";
import { COPY, type Copy } from "../src/i18n";
import { SIGNATURE } from "../src/i18n/signature";

const FACTS: Omit<Facts, "lang"> = {
  kind: "target",
  origin: "São Paulo",
  destination: "Recife",
  depart: parseDay("2027-02-20"),
  comeback: parseDay("2027-02-25"),
  airline: "LATAM",
  cost: { fare: 360, bags: 280, seat: 0, credit: 0 },
  target: 670,
  ceiling: 900,
  daysLeft: 12,
  readings: 41,
  lastAlert: null,
  returned: false,
};

const strings = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : typeof value === "object" && value !== null
      ? Object.values(value).flatMap(strings)
      : [];

/** Idiomas que ainda reaproveitam o português ficam de fora até ganharem texto próprio. */
const TRANSLATED = LANGUAGES.filter((lang) => lang === "pt" || COPY[lang] !== COPY.pt);

describe.each(TRANSLATED)("copy %s", (lang) => {
  const facts: Facts = { ...FACTS, lang };
  const text: Copy["writer"] = COPY[lang].writer;
  const total = sum(facts.cost);
  const wrongKinds = (sentence: string): MarkKind[] =>
    verify(sentence, facts)
      .marks.filter((mark) => !mark.ok)
      .map((mark) => mark.kind);

  it("approves the good example", () => {
    const sentence = fill(text.sentences.good, {
      gap: money(Math.abs(facts.target - total), lang),
      days: facts.daysLeft,
    });
    expect(wrongKinds(sentence)).toEqual([]);
  });

  it("catches each bad example for the reason it shows", () => {
    const number = fill(text.sentences.number, { wrong: money(Math.round(total * 0.83), lang) });
    const other = Object.values(AIRLINES).find((name) => name !== facts.airline) ?? "";
    const airline = fill(text.sentences.airline, { airline: other });
    expect(wrongKinds(number)).toEqual(["money"]);
    expect(wrongKinds(text.sentences.promise)).toContain("promise");
    expect(wrongKinds(airline)).toEqual(["airline"]);
  });

  it("has no em dash", () => {
    expect(strings(COPY[lang]).filter((item) => item.includes("\u2014"))).toEqual([]);
  });
});

describe.each(LANGUAGES)("signature %s", (lang) => {
  it("carries the copyright of the author, without em dash", () => {
    const { copyright, by, portfolio } = SIGNATURE[lang];
    expect(copyright).toMatch(/^© 2026 Vitor Guedes · FlightS, /);
    expect([copyright, by, portfolio].filter((item) => item.includes("\u2014"))).toEqual([]);
  });
});
