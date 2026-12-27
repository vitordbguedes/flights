/** Semente da demonstração em cada dia, escolhida por `scripts/pick-seeds.ts`. */

import table from "./seeds.json";
import type { Day } from "./engine/dates";

/** Quando a tabela acaba, a semente zero continua valendo: a simulação só perde a curadoria. */
export function seedFor(day: Day): string {
  const code = table.sementes.charAt(day - table.inicio) || "0";
  return `demo-${Number.parseInt(code, 36)}`;
}
