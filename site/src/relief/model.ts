/**
 * Desenho da maquete num canvas 2D: a folha vista de cima (planta) ou de lado (maquete), com os
 * degraus do relevo iluminados de um lado só.
 */

import { columns, lift, plot, rows, type Ring } from "./terrain";

export interface View {
  /** 0 é a planta, vista de cima; 1 é a maquete, vista de lado. */
  tilt: number;
  /** Giro extra, em radianos, somado ao da maquete. */
  yaw: number;
}

export interface Box {
  width: number;
  height: number;
}

export type Plane = readonly [number, number, number, number, number, number];

export interface Projection {
  /** Transformação da folha, na ordem do canvas: a, b, c, d, e, f. */
  plane: Plane;
  /** Quantos pixels sobe a altura 1. */
  rise: number;
}

const TURN = (-21 * Math.PI) / 180;
const FLATTEN = 0.5;
const RISE = 0.1;
const SLAB = 0.022;
/** Folga do enquadramento: o giro e a inclinação que o ponteiro pode somar sem a maquete sair. */
export const SWAY = (7 * Math.PI) / 180;
export const PLAY = 0.1;
const LIGHT = { x: -0.75, y: -0.66 };
const TALLEST = lift(1);

const mix = (from: number, to: number, share: number) => from + (to - from) * share;

function corners(angle: number, squash: number): [number, number][] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [
    [0, 0],
    [columns, 0],
    [columns, rows],
    [0, rows],
  ].map(([x = 0, y = 0]) => [x * cos - y * sin, (x * sin + y * cos) * squash]);
}

/**
 * Encaixa a folha na área disponível. O enquadramento é calculado para a inclinação de base com
 * toda a folga do ponteiro, para a maquete não mudar de tamanho enquanto se mexe.
 */
export function project(view: View, base: number, { width, height }: Box): Projection {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  let headroom = 0;
  for (const tilt of [base, Math.min(1 + PLAY, base + PLAY)]) {
    for (const yaw of [-SWAY, 0, SWAY]) {
      for (const [x, y] of corners(TURN * tilt + yaw * tilt, mix(1, FLATTEN, tilt))) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      headroom = Math.max(headroom, RISE * columns * TALLEST * tilt);
    }
  }
  const slab = SLAB * columns * base;
  const spanX = (right - left) * 1.02;
  const spanY = bottom - top + headroom + slab;
  const scale = Math.min(width / spanX, height / spanY);
  const offsetX = (width - (right - left) * scale) / 2 - left * scale;
  const offsetY = (height - spanY * scale) / 2 + (headroom - top) * scale;

  const angle = TURN * view.tilt + view.yaw * view.tilt;
  const squash = mix(1, FLATTEN, view.tilt);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    plane: [
      cos * scale,
      sin * squash * scale,
      -sin * scale,
      cos * squash * scale,
      offsetX,
      offsetY,
    ],
    rise: RISE * columns * scale * view.tilt,
  };
}

export function toScreen(
  { plane, rise }: Projection,
  x: number,
  y: number,
  level: number,
): { x: number; y: number } {
  return {
    x: plane[0] * x + plane[2] * y + plane[4],
    y: plane[1] * x + plane[3] * y + plane[5] - lift(level) * rise,
  };
}

export type Rgb = readonly [number, number, number];

export interface Palette {
  board: string;
  boardSide: string;
  boardEdge: string;
  grid: string;
  words: string;
  ink: string;
  plate: string;
  /** Haste do alfinete e linha da leitura atual, sobre a folha escura. */
  light: string;
  accent: Rgb;
  /** Tons do mais barato ao mais caro, em partes iguais. */
  ramp: readonly Rgb[];
  shadow: string;
}

export const css = ([r, g, b]: Rgb, alpha = 1): string =>
  alpha === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`;

export const blend = (from: Rgb, to: Rgb, share: number): Rgb => [
  Math.round(mix(from[0], to[0], share)),
  Math.round(mix(from[1], to[1], share)),
  Math.round(mix(from[2], to[2], share)),
];

/** Clareia (positivo) ou escurece (negativo), para as laterais dos degraus. */
export const shade = (color: Rgb, amount: number): Rgb =>
  blend(color, amount > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(amount));

/** Cor de cada nível, como nas cartas de relevo: frio embaixo, quente no alto. */
export function levelColor(level: number, { ramp }: Palette): Rgb {
  const place = Math.min(1, Math.max(0, level)) * (ramp.length - 1);
  const below = Math.min(ramp.length - 2, Math.floor(place));
  const [from, to] = [ramp[below], ramp[below + 1]];
  return from && to ? blend(from, to, place - below) : [128, 128, 128];
}

type Point = readonly [number, number];

export interface Terrain {
  levels: readonly number[];
  rings: readonly (readonly Ring[])[];
  /** A meta na escala da altura, e o que fica nela ou abaixo: a água que enche os vales. */
  target: number;
  water: readonly Ring[];
}

export function drawModel(
  context: CanvasRenderingContext2D,
  terrain: Terrain,
  projection: Projection,
  palette: Palette,
  /** O que vai impresso na folha, por baixo do relevo. */
  print: (projection: Projection) => void,
): void {
  const { plane, rise } = projection;
  const at = (x: number, y: number): Point => [
    plane[0] * x + plane[2] * y + plane[4],
    plane[1] * x + plane[3] * y + plane[5],
  ];
  drawBoard(context, at, projection, palette);
  print(projection);

  let flooded = terrain.water.length === 0;
  terrain.rings.forEach((rings, index) => {
    const level = terrain.levels[index];
    if (rings.length === 0 || level === undefined) return;
    if (!flooded && level > terrain.target) {
      drawWater(context, terrain.water, at, lift(terrain.target) * rise, palette);
      flooded = true;
    }
    const below = index === 0 ? -1 : (terrain.levels[index - 1] ?? 0);
    const top = lift(level) * rise;
    const step = top - lift(below) * rise;
    const color = levelColor(level, palette);
    const outline = rings.map((ring) => ring.map(([x = 0, y = 0]) => at(x, y)));
    if (step > 0.4) {
      if (index > 0) drawShadow(context, outline, top - step, step, palette);
      drawWalls(context, outline, rings, top - step, step, color);
    }
    context.beginPath();
    for (const ring of outline) trace(context, ring, -top);
    context.fillStyle = css(color);
    context.fill();
    // Fio claro na aresta: é o que separa uma camada da outra sobre o fundo escuro.
    context.strokeStyle = css(shade(color, 0.28));
    context.lineWidth = 0.7;
    context.stroke();
  });
  if (!flooded) drawWater(context, terrain.water, at, lift(terrain.target) * rise, palette);
}

/** A meta como nível da água: o que fica nela ou abaixo aparece coberto de magenta. */
function drawWater(
  context: CanvasRenderingContext2D,
  water: readonly Ring[],
  at: Place,
  top: number,
  palette: Palette,
): void {
  context.beginPath();
  for (const ring of water)
    trace(
      context,
      ring.map(([x = 0, y = 0]) => at(x, y)),
      -top,
    );
  context.fillStyle = css(palette.accent, 0.62);
  context.fill();
  context.lineWidth = 1.5;
  context.strokeStyle = css(palette.accent);
  context.stroke();
}

function trace(context: CanvasRenderingContext2D, ring: readonly Point[], shift: number): void {
  ring.forEach(([x, y], index) => {
    if (index === 0) context.moveTo(x, y + shift);
    else context.lineTo(x, y + shift);
  });
  context.closePath();
}

type Place = (x: number, y: number) => Point;

/** A placa de papelão da maquete, com a espessura à mostra quando vista de lado. */
function drawBoard(
  context: CanvasRenderingContext2D,
  at: Place,
  { rise }: Projection,
  palette: Palette,
): void {
  const corners = [at(0, 0), at(columns, 0), at(columns, rows), at(0, rows)];
  const thickness = (SLAB / RISE) * rise;
  if (thickness > 0.5) {
    const [cx, cy] = at(columns / 2, rows / 2);
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % corners.length] ?? from;
      // Só as bordas voltadas para quem olha mostram a espessura.
      if ((from[1] + to[1]) / 2 <= cy) return;
      context.beginPath();
      context.moveTo(...from);
      context.lineTo(...to);
      context.lineTo(to[0], to[1] + thickness);
      context.lineTo(from[0], from[1] + thickness);
      context.closePath();
      context.fillStyle = (from[0] + to[0]) / 2 < cx ? palette.boardSide : palette.boardEdge;
      context.fill();
    });
  }
  context.beginPath();
  trace(context, corners, 0);
  context.fillStyle = palette.board;
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = palette.grid;
  context.stroke();

  // O retângulo das datas: o que ainda não foi lido fica só no contorno tracejado.
  context.beginPath();
  trace(
    context,
    [
      at(plot.left, plot.top),
      at(plot.right, plot.top),
      at(plot.right, plot.bottom),
      at(plot.left, plot.bottom),
    ],
    0,
  );
  context.setLineDash([3, 3]);
  context.strokeStyle = palette.grid;
  context.stroke();
  context.setLineDash([]);
}

/** Sombra curta de cada degrau sobre o de baixo, do lado oposto à luz. */
function drawShadow(
  context: CanvasRenderingContext2D,
  outline: readonly (readonly Point[])[],
  floor: number,
  step: number,
  palette: Palette,
): void {
  context.beginPath();
  for (const ring of outline) {
    trace(
      context,
      ring.map(([x, y]) => [x + step * 1.1, y + step * 0.45] as const),
      -floor,
    );
  }
  context.fillStyle = palette.shadow;
  context.fill();
}

const FACES = 10;

/** Laterais do degrau, separadas em faixas pela luz que cada trecho recebe. */
function drawWalls(
  context: CanvasRenderingContext2D,
  outline: readonly (readonly Point[])[],
  rings: readonly Ring[],
  floor: number,
  step: number,
  color: Rgb,
): void {
  const faces = Array.from({ length: FACES }, () => new Path2D());
  const used = new Array<boolean>(FACES).fill(false);
  outline.forEach((points, r) => {
    const ring = rings[r];
    if (!ring) return;
    const turn = Math.sign(area(ring)) || 1;
    for (let i = 0; i < points.length - 1; i++) {
      const [x1, y1] = points[i] ?? [0, 0];
      const [x2, y2] = points[i + 1] ?? [0, 0];
      const length = Math.hypot(x2 - x1, y2 - y1);
      if (length < 1e-6) continue;
      const nx = (turn * (y2 - y1)) / length;
      const ny = (-turn * (x2 - x1)) / length;
      if (ny < -0.05) continue;
      const lit = (nx * LIGHT.x + ny * LIGHT.y + 1) / 2;
      const face = Math.min(FACES - 1, Math.max(0, Math.floor(lit * FACES)));
      const [ax, ay, bx, by] = x1 < x2 ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
      const path = faces[face];
      if (!path) continue;
      path.moveTo(ax, ay - floor + 0.4);
      path.lineTo(bx + 0.4, by - floor + 0.4);
      path.lineTo(bx + 0.4, by - floor - step - 0.4);
      path.lineTo(ax, ay - floor - step - 0.4);
      path.closePath();
      used[face] = true;
    }
  });
  faces.forEach((path, face) => {
    if (!used[face]) return;
    context.fillStyle = css(shade(color, -0.62 + (face / (FACES - 1)) * 0.5));
    context.fill(path);
  });
}

function area(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1 = 0, y1 = 0] = ring[i] ?? [];
    const [x2 = 0, y2 = 0] = ring[i + 1] ?? [];
    sum += x1 * y2 - x2 * y1;
  }
  return sum;
}

let grain: HTMLCanvasElement | null = null;

/** Grão de material sobre o que já foi desenhado: um ladrilho de ruído, feito uma vez só. */
export function drawGrain(context: CanvasRenderingContext2D, { width, height }: Box): void {
  if (!grain) {
    const size = 128;
    grain = document.createElement("canvas");
    grain.width = size;
    grain.height = size;
    const tile = grain.getContext("2d");
    if (!tile) return;
    const image = tile.createImageData(size, size);
    let state = 7;
    for (let i = 0; i < image.data.length; i += 4) {
      state = (state * 16_807) % 2_147_483_647;
      const tone = state % 256;
      image.data.set([tone, tone, tone, 255], i);
    }
    tile.putImageData(image, 0, 0);
  }
  const pattern = context.createPattern(grain, "repeat");
  if (!pattern) return;
  context.save();
  // Só alcança a maquete: fora dela o canvas é transparente.
  context.globalCompositeOperation = "source-atop";
  context.globalAlpha = 0.07;
  context.fillStyle = pattern;
  context.fillRect(0, 0, width, height);
  context.restore();
}
