/** A demonstração de cada dia abre em um aviso de meta, com datas em magenta no calendário. */

import { expect, it } from "vitest";
import { seedFor, tellsTheStory } from "../src/seeds";
import table from "../src/seeds.json";

it("opens on a target alert on every sampled day", () => {
  const last = table.sementes.length / 2 - 1;
  const days = Array.from({ length: 24 }, (_, i) => table.inicio + Math.round((i * last) / 23));
  expect(days.filter((day) => !tellsTheStory(seedFor(day), day))).toEqual([]);
});
