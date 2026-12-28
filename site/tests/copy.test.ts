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

/** Os espaços a preencher de cada frase, na ordem do objeto. */
const slots = (value: unknown): string[] =>
  strings(value).map((item) => (item.match(/\{\w+\}/g) ?? []).sort().join(" "));

describe.each(LANGUAGES.filter((lang) => lang !== "pt"))("translation %s", (lang) => {
  it("fills the same blanks as the Portuguese text", () => {
    expect(slots(COPY[lang])).toEqual(slots(COPY.pt));
  });

  it("has its own text", () => {
    const original = strings(COPY.pt);
    const sentences = strings(COPY[lang]).filter((item) => item.length > 40);
    expect(sentences.filter((item) => original.includes(item))).toEqual([]);
  });
});

describe.each(LANGUAGES)("copy %s", (lang) => {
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
  it("carries the name and the copyright of the author", () => {
    const { copyright, project } = SIGNATURE[lang];
    expect(copyright).toMatch(/^© 2026 Vitor Guedes\. \S/);
    expect(project).toMatch(/ Vitor Guedes$/);
  });
});
