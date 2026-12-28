/**
 * Abertura: o calendário de custo como maquete.
 *
 * A largura são os dias de ida, a profundidade são os dias de vigia e a altura é o custo, na mesma
 * escala do calendário. A maquete cresce até a leitura que está na tela, então a borda da frente é
 * o calendário logo abaixo. O alfinete marca a data escolhida e o magenta, o que cabe na meta.
 */

import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import type { Check } from "../demo";
import { weekday, type Day } from "../engine/dates";
import type { Watch } from "../engine/types";
import { dayMonth, fill, moment, money } from "../format";
import { useLocale } from "../i18n";
import { dailyCosts, fareTable, type FareTable } from "../relief/fares";
import {
  PLAY,
  SWAY,
  css,
  drawGrain,
  drawModel,
  project,
  toScreen,
  type Palette,
  type Projection,
  type Rgb,
  type Terrain,
  type View,
} from "../relief/model";
import {
  columns,
  contourLines,
  heightOf,
  levelsFor,
  plot,
  rows,
  surface,
  toSheet,
  waterLines,
  type Grid,
} from "../relief/terrain";
import type { Domain } from "./Calendar";

interface Props {
  watch: Watch;
  seed: string;
  today: Day;
  checks: readonly Check[];
  index: number;
  domain: Domain;
}

/** Subida da planta à maquete e crescimento até a leitura da tela, na primeira vez que aparece. */
const RISE_MS = 1500;
const GROW = { from: 150, ms: 3000 };
const PIN_FADE_MS = 500;
/** Depois da abertura: um giro lento de vai e volta, e a frente seguindo a linha do tempo. */
const DRIFT_MS = 32_000;
const DRIFT = SWAY * 0.5;
const FOLLOW_MS = 170;
const IDLE_FRAME_MS = 33;

const ease = (share: number) => 1 - (1 - share) ** 3;
const easeInOut = (share: number) => (share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2);
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

interface Motion {
  /** Relógio da animação: só anda com a maquete visível. */
  clock: number;
  introDone: boolean;
  tilt: number;
  front: number;
  yaw: number;
  pointer: { yaw: number; tilt: number };
  aim: { yaw: number; tilt: number };
}

export function FareRelief({ watch, seed, today, checks, index, domain }: Props) {
  const { lang, copy } = useLocale();
  const text = copy.relief;
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const daily = useMemo(
    () => dailyCosts(watch, seed, today, checks),
    // Os preços não dependem da meta nem do teto.
    [checks],
  );
  const table = useMemo(() => fareTable(watch, seed, today, checks, index, daily), [daily, index]);
  const grid: Grid = { columns: table.departs.length, rows: table.days };

  const latest = useRef({ table, grid, domain, target: watch.target, lang, copy });
  latest.current = { table, grid, domain, target: watch.target, lang, copy };

  const motion = useRef<Motion>({
    clock: 0,
    introDone: false,
    tilt: 0,
    front: -1,
    yaw: 0,
    pointer: { yaw: 0, tilt: 0 },
    aim: { yaw: 0, tilt: 0 },
  });
  const paint = useRef<() => void>(() => undefined);
  const cache = useRef<{ key: string; terrain: Terrain | null; heights: Float32Array }>({
    key: "",
    terrain: null,
    heights: new Float32Array(columns * rows),
  });
  const palette = useRef<Palette | null>(null);
  /** Com movimento reduzido: um quadro parado, refeito só quando os dados mudam. */
  const still = useRef(false);

  useLayoutEffect(() => {
    paint.current = () => {
      const box = frame.current;
      const surfaceElement = canvas.current;
      const context = surfaceElement?.getContext("2d");
      if (!box || !surfaceElement || !context || box.clientWidth === 0) return;
      palette.current ??= readPalette(box);
      const colors = palette.current;
      const { clientWidth: width, clientHeight: height } = box;
      fitCanvas(surfaceElement, context, width, height);

      const now = latest.current;
      const state = motion.current;
      if (still.current) state.front = now.table.rows.length - 1;
      const target = heightOf(now.target, now.domain);
      const terrain = terrainFor(
        cache.current,
        now.table,
        now.grid,
        now.domain,
        target,
        state.front,
      );
      const view: View = {
        tilt: state.tilt + state.pointer.tilt,
        yaw: state.yaw + state.pointer.yaw,
      };
      const projection = project(view, state.tilt, { width, height });
      drawModel(context, terrain, projection, colors, (sheet) => {
        printSheet(context, sheet, now.table, now.grid, colors, now);
      });
      drawGrain(context, { width, height });
      drawFront(context, projection, now.grid, state.front, colors);
      const shown = clamp01((state.front - (now.table.rows.length - 1) + 0.15) / 0.15);
      const fade = state.introDone ? 1 : shown;
      // O alfinete anda junto com a borda da frente enquanto ela alcança a leitura nova.
      const row = Math.max(0, Math.min(state.front, now.table.rows.length - 1));
      if (fade > 0) drawPin(context, projection, now, terrain, colors, { row, alpha: fade, width });
    };
    paint.current();
  });

  useEffect(() => {
    const box = frame.current;
    if (!box) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let request = 0;
    let last = 0;
    let drawn = 0;

    const settle = () => {
      const state = motion.current;
      state.introDone = true;
      state.tilt = 1;
      state.yaw = 0;
      state.pointer = { yaw: 0, tilt: 0 };
      state.front = latest.current.table.rows.length - 1;
    };

    const step = (time: number) => {
      request = 0;
      const dt = last === 0 ? 16 : Math.min(64, time - last);
      last = time;
      const state = motion.current;
      state.clock += dt;
      const goal = latest.current.table.rows.length - 1;
      let busy: boolean;
      if (!state.introDone) {
        state.tilt = ease(clamp01(state.clock / RISE_MS));
        const grown = easeInOut(clamp01((state.clock - GROW.from) / GROW.ms));
        state.front = -0.6 + (goal + 0.6) * grown;
        state.introDone = state.clock >= GROW.from + GROW.ms + PIN_FADE_MS;
        if (state.introDone) state.clock = 0;
        busy = true;
      } else {
        const follow = 1 - Math.exp(-dt / FOLLOW_MS);
        const gap = goal - state.front;
        state.front = Math.abs(gap) < 0.002 ? goal : state.front + gap * follow;
        state.yaw =
          DRIFT * Math.sin((2 * Math.PI * state.clock) / DRIFT_MS) * clamp01(state.clock / 4000);
        busy = Math.abs(gap) > 0.002;
      }
      const smooth = 1 - Math.exp(-dt / 260);
      state.pointer.yaw += (state.aim.yaw - state.pointer.yaw) * smooth;
      state.pointer.tilt += (state.aim.tilt - state.pointer.tilt) * smooth;
      busy ||=
        Math.abs(state.aim.yaw - state.pointer.yaw) > 0.001 ||
        Math.abs(state.aim.tilt - state.pointer.tilt) > 0.001;
      if (busy || time - drawn >= IDLE_FRAME_MS) {
        drawn = time;
        paint.current();
      }
      schedule();
    };
    const schedule = () => {
      if (request === 0 && visible && !document.hidden && !reduced.matches) {
        request = requestAnimationFrame(step);
      }
    };
    const pause = () => {
      cancelAnimationFrame(request);
      request = 0;
      last = 0;
    };
    const update = () => {
      still.current = reduced.matches;
      if (reduced.matches) {
        pause();
        settle();
        paint.current();
        return;
      }
      if (visible && !document.hidden) schedule();
      else pause();
    };

    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      update();
    });
    watcher.observe(box);
    const resized = new ResizeObserver(() => {
      paint.current();
    });
    resized.observe(box);
    document.addEventListener("visibilitychange", update);
    reduced.addEventListener("change", update);
    void document.fonts.ready.then(() => {
      paint.current();
    });
    update();
    return () => {
      pause();
      watcher.disconnect();
      resized.disconnect();
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", update);
    };
  }, []);

  const aim = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = clamp01((event.clientX - box.left) / box.width) * 2 - 1;
    const y = clamp01((event.clientY - box.top) / box.height) * 2 - 1;
    motion.current.aim = { yaw: x * SWAY * 0.5, tilt: y * PLAY };
  };
  const release = () => {
    motion.current.aim = { yaw: 0, tilt: 0 };
  };

  const summary = fill(text.label, {
    departs: grid.columns,
    days: grid.rows,
    when: moment(table.readAt, lang),
    depart: dayMonth(table.pin.depart, lang),
    total: money(table.pin.total, lang),
  });

  return (
    <figure class="relief">
      <div class="relief-stage" ref={frame} onPointerMove={aim} onPointerLeave={release}>
        <canvas ref={canvas} role="img" aria-label={summary} />
      </div>
      <figcaption>{text.caption}</figcaption>
    </figure>
  );
}

function terrainFor(
  cache: { key: string; terrain: Terrain | null; heights: Float32Array },
  table: FareTable,
  grid: Grid,
  domain: Domain,
  target: number,
  front: number,
): Terrain {
  const shown = Math.min(front, table.rows.length - 1);
  const key = [
    table.readAt,
    table.departs[0],
    grid.columns,
    grid.rows,
    table.rows.length,
    table.pin.total,
    domain.low,
    domain.high,
    target,
    shown.toFixed(3),
  ].join("|");
  if (cache.key === key && cache.terrain) return cache.terrain;
  const levels = levelsFor(target);
  const heights = surface(table.rows, grid, domain, shown, cache.heights);
  cache.key = key;
  cache.terrain = {
    levels,
    rings: contourLines(heights, levels),
    target,
    water: waterLines(heights, target),
  };
  return cache.terrain;
}

interface Words {
  lang: Parameters<typeof dayMonth>[1];
  copy: { relief: { depart: string; watched: string } };
}

/**
 * Linhas das semanas impressas na folha e, ao longo das bordas dela, as datas e os eixos. O texto
 * acompanha o ângulo da borda, mas não achata com a folha, para continuar legível.
 */
function printSheet(
  context: CanvasRenderingContext2D,
  projection: Projection,
  table: FareTable,
  grid: Grid,
  colors: Palette,
  { lang, copy }: Words,
): void {
  const { plane } = projection;
  const scale = Math.hypot(plane[0], plane[2]);
  const line = plot.bottom + (rows - plot.bottom) * 0.42;

  // Uma linha por segunda-feira, como as semanas do calendário.
  context.save();
  context.transform(...plane);
  context.beginPath();
  table.departs.forEach((day, column) => {
    if (weekday(day) !== 0) return;
    const { x } = toSheet(grid, column, 0);
    context.moveTo(x, plot.top);
    context.lineTo(x, plot.bottom + 3);
  });
  context.lineWidth = 0.6 / scale;
  context.strokeStyle = colors.grid;
  context.stroke();
  context.restore();

  const along = (x: number, y: number, dx: number, dy: number) => {
    const from = toScreen(projection, x, y, -1);
    const to = toScreen(projection, x + dx, y + dy, -1);
    let angle = Math.atan2(to.y - from.y, to.x - from.x);
    if (Math.abs(angle) > Math.PI / 2) angle += Math.PI;
    return { ...from, angle };
  };
  const write = (
    value: string,
    spot: { x: number; y: number; angle: number },
    align: CanvasTextAlign,
  ) => {
    context.save();
    context.translate(spot.x, spot.y);
    context.rotate(spot.angle);
    context.textAlign = align;
    context.fillText(value, 0, 0);
    context.restore();
  };
  context.save();
  context.fillStyle = colors.words;
  context.textBaseline = "middle";
  context.font = "400 11px B612, Verdana, sans-serif";
  const first = table.departs[0];
  const last = table.departs.at(-1);
  if (first !== undefined) write(dayMonth(first, lang), along(plot.left, line, 1, 0), "left");
  if (last !== undefined) write(dayMonth(last, lang), along(plot.right, line, 1, 0), "right");
  write(copy.relief.depart, along((plot.left + plot.right) / 2, line, 1, 0), "center");
  write(copy.relief.watched, along(plot.left * 0.45, (plot.top + plot.bottom) / 2, 0, 1), "center");
  context.restore();
}

/** A leitura atual: uma linha de luz sobre a folha, na borda até onde os dias já foram lidos. */
function drawFront(
  context: CanvasRenderingContext2D,
  projection: Projection,
  grid: Grid,
  front: number,
  colors: Palette,
): void {
  if (front < 0) return;
  const { y } = toSheet(grid, 0, front);
  const from = toScreen(projection, plot.left - 5, y, -1);
  const to = toScreen(projection, plot.right + 4, y, -1);
  context.save();
  context.strokeStyle = colors.light;
  context.lineCap = "round";
  for (const [width, alpha] of [
    [9, 0.06],
    [4, 0.14],
    [1.2, 0.95],
  ] as const) {
    context.globalAlpha = alpha;
    context.lineWidth = width;
    context.beginPath();
    context.moveTo(from.x, from.y);
    context.lineTo(to.x, to.y);
    context.stroke();
  }
  context.restore();
}

/** O alfinete na data escolhida da fileira da frente, com o custo dela. */
function drawPin(
  context: CanvasRenderingContext2D,
  projection: Projection,
  {
    table,
    grid,
    domain,
    lang,
  }: { table: FareTable; grid: Grid; domain: Domain; lang: Words["lang"] },
  terrain: Terrain,
  colors: Palette,
  { row, alpha, width }: { row: number; alpha: number; width: number },
): void {
  const { x, y } = toSheet(grid, table.pin.column, row);
  const height = heightOf(table.pin.total, domain);
  const step = terrain.levels.filter((level) => level <= height + 1e-6).at(-1) ?? 0;
  const base = toScreen(projection, x, y, step);
  const stem = 40;
  const top = { x: base.x, y: base.y - stem };

  context.save();
  context.globalAlpha = alpha;
  context.beginPath();
  context.moveTo(Math.round(base.x) + 0.5, base.y);
  context.lineTo(Math.round(top.x) + 0.5, top.y);
  context.lineWidth = 1.2;
  context.strokeStyle = colors.light;
  context.stroke();

  context.beginPath();
  context.ellipse(base.x, base.y, 4, 2.6, 0, 0, 2 * Math.PI);
  context.fillStyle = css(colors.accent);
  context.fill();
  context.lineWidth = 1.2;
  context.stroke();

  const date = dayMonth(table.pin.depart, lang);
  const total = money(table.pin.total, lang);
  context.font = "700 12px B612, Verdana, sans-serif";
  const boxWidth =
    Math.max(
      context.measureText(date).width,
      measure(context, total, "400 12px B612, Verdana, sans-serif"),
    ) + 14;
  const boxHeight = 36;
  const flip = top.x + boxWidth + 6 > width;
  const left = flip ? top.x - boxWidth : top.x;
  const boxTop = Math.max(1, top.y - boxHeight);
  context.fillStyle = colors.plate;
  context.fillRect(Math.round(left) + 0.5, Math.round(boxTop) + 0.5, boxWidth, boxHeight);
  context.strokeRect(Math.round(left) + 0.5, Math.round(boxTop) + 0.5, boxWidth, boxHeight);
  context.fillStyle = colors.ink;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillText(date, left + 7, boxTop + 15);
  context.font = "400 12px B612, Verdana, sans-serif";
  context.fillText(total, left + 7, boxTop + 30);
  context.restore();
}

function measure(context: CanvasRenderingContext2D, value: string, font: string): number {
  const previous = context.font;
  context.font = font;
  const size = context.measureText(value).width;
  context.font = previous;
  return size;
}

function rgbOf(value: string): Rgb {
  const hex = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value.trim());
  if (!hex) return [128, 128, 128];
  return [parseInt(hex[1] ?? "80", 16), parseInt(hex[2] ?? "80", 16), parseInt(hex[3] ?? "80", 16)];
}

/** As cores moram na folha de estilo; o canvas as lê de lá para não haver duas versões. */
function readPalette(element: Element): Palette {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    board: read("--relief-board"),
    boardSide: read("--relief-side"),
    boardEdge: read("--relief-edge"),
    grid: read("--relief-grid"),
    words: read("--relief-words"),
    ink: read("--ink"),
    plate: read("--plate"),
    light: read("--relief-light"),
    accent: rgbOf(read("--relief-accent")),
    ramp: read("--relief-ramp").split(/\s+/).map(rgbOf),
    shadow: read("--relief-shadow"),
  };
}

function fitCanvas(
  element: HTMLCanvasElement,
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): void {
  const density = Math.min(2, window.devicePixelRatio || 1);
  const pixelWidth = Math.round(width * density);
  const pixelHeight = Math.round(height * density);
  if (element.width !== pixelWidth || element.height !== pixelHeight) {
    element.width = pixelWidth;
    element.height = pixelHeight;
  }
  context.setTransform(density, 0, 0, density, 0, 0);
  context.clearRect(0, 0, width, height);
}
