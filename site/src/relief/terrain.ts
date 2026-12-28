/**
 * A folha da maquete e o relevo sobre ela.
 *
 * A folha tem tamanho fixo em células, seja qual for a janela de datas. Os dados ocupam um
 * retângulo dela; em volta fica uma margem lisa, onde vão impressas as datas. A altura num nó da
 * grade é o custo lido; entre dois nós o relevo é interpolado, como as curvas de nível de uma carta.
 */

import { contours } from "d3-contour";
import type { Domain } from "../components/Calendar";

export const columns = 176;
export const rows = 112;

/** Onde ficam os dados, em células. A margem da frente é mais larga para caber as datas. */
export const plot = { left: 11, right: columns - 9, top: 7, bottom: rows - 21 } as const;

/** Espessura da placa em que o relevo é colado, na mesma unidade da altura. */
export const PLINTH = 0.05;
const GROUND = -1;
const STEPS = 14;

export interface Grid {
  /** Quantos dias de ida há na janela e quantos dias de vigia a maquete reserva. */
  columns: number;
  rows: number;
}

/** De nó da grade (dia de ida, dia de vigia) para células da folha. */
export function toSheet(grid: Grid, column: number, row: number): { x: number; y: number } {
  return {
    x: plot.left + (column / Math.max(1, grid.columns - 1)) * (plot.right - plot.left),
    y: plot.top + (row / Math.max(1, grid.rows - 1)) * (plot.bottom - plot.top),
  };
}

/** Custo na escala do calendário: 0 no fundo da escala, 1 no topo. Acima do topo, achata. */
export const heightOf = (cost: number, { low, high }: Domain): number =>
  Math.min(1, Math.max(0, (cost - low) / Math.max(1, high - low)));

/**
 * Altura de cada célula da folha. Só as fileiras até `front` têm relevo; as de depois ainda não
 * foram lidas e ficam lisas. `front` pode ser fracionário enquanto a maquete cresce.
 */
export function surface(
  costs: readonly (readonly number[])[],
  grid: Grid,
  domain: Domain,
  front: number,
  into: Float32Array = new Float32Array(columns * rows),
): Float32Array {
  into.fill(GROUND);
  const spanX = plot.right - plot.left;
  const spanY = plot.bottom - plot.top;
  const lastColumn = grid.columns - 1;
  const lastRow = costs.length - 1;
  const height = (row: number, column: number) => {
    const cost = costs[row]?.[column];
    return cost === undefined || Number.isNaN(cost) ? 0 : heightOf(cost, domain);
  };
  for (let cy = 0; cy < rows; cy++) {
    const v = ((cy + 0.5 - plot.top) / spanY) * Math.max(1, grid.rows - 1);
    if (v < 0 || v > front || v > lastRow + 0.5) continue;
    const r0 = Math.min(lastRow, Math.floor(v));
    const r1 = Math.min(lastRow, r0 + 1);
    const dv = Math.min(1, v - r0);
    for (let cx = 0; cx < columns; cx++) {
      const u = ((cx + 0.5 - plot.left) / spanX) * lastColumn;
      if (u < 0 || u > lastColumn) continue;
      const c0 = Math.min(lastColumn, Math.floor(u));
      const c1 = Math.min(lastColumn, c0 + 1);
      const du = u - c0;
      const back = height(r0, c0) * (1 - du) + height(r0, c1) * du;
      const near = height(r1, c0) * (1 - du) + height(r1, c1) * du;
      into[cy * columns + cx] = back * (1 - dv) + near * dv;
    }
  }
  return into;
}

/**
 * Curvas de nível: uma a cada 1/14 da escala e uma exatamente na meta, para a borda do que cabe
 * nela ser a linha magenta. O nível 0 é a placa: tudo o que já foi lido.
 */
export function levelsFor(target: number): number[] {
  const regular = Array.from({ length: STEPS - 1 }, (_, i) => (i + 1) / STEPS);
  const inside = target > 0 && target < 1;
  const kept = inside ? regular.filter((level) => Math.abs(level - target) > 0.022) : regular;
  return [0, ...kept, ...(inside ? [target] : [])].sort((a, b) => a - b);
}

export type Ring = readonly (readonly number[])[];

/**
 * Onde o relevo já lido fica na meta ou abaixo dela. Entre nós a altura é média dos vizinhos, então
 * só há água perto de um dia que de fato cabe na meta.
 */
export function waterLines(heights: Float32Array, target: number): Ring[] {
  const depth = new Float32Array(heights.length);
  heights.forEach((height, cell) => {
    depth[cell] = height < 0 ? -1 : target - height;
  });
  const [water] = contours().size([columns, rows]).thresholds([0])(depth as unknown as number[]);
  return water ? water.coordinates.flat() : [];
}

export function contourLines(heights: Float32Array, levels: readonly number[]): Ring[][] {
  return contours()
    .size([columns, rows])
    .thresholds(levels as number[])(heights as unknown as number[])
    .map((level) => level.coordinates.flat());
}

/** Quanto um nível sobe acima da folha. */
export const lift = (level: number): number => (level < 0 ? 0 : PLINTH + level);
