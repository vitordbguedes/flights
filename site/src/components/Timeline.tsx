/** O menor custo da janela em cada leitura, com avisos, buracos de leitura e o ponto mostrado. */

import { useRef, useState } from "preact/hooks";
import type { Check } from "../demo";
import { DAY, type Instant } from "../engine/dates";
import { QUOTA } from "../engine/simulation";
import type { Limits } from "../demo";
import { dayMonth, fill, formatDate, integer, localDay, moment, money } from "../format";
import { useLocale } from "../i18n";
import { followPointer, useWidth } from "./hooks";

interface Props {
  checks: readonly Check[];
  index: number;
  limits: Limits;
  playing: boolean;
  cut: boolean;
  onIndex: (index: number) => void;
  onPlay: () => void;
  onCut: () => void;
  onRedraw: () => void;
}

const HEIGHT = 132;
const AXIS = 22;
const TOP = 10;
const LEFT = 56;
const RIGHT = 12;

export function Timeline(props: Props) {
  const { checks, index, limits, playing, cut, onIndex } = props;
  const { copy } = useLocale();
  const text = copy.timeline;
  const current = checks[index];
  const alerts = checks.flatMap((check, i) => (check.facts ? [i] : []));
  const nextAlert = alerts.find((i) => i > index) ?? alerts[0];

  return (
    <section class="timeline" aria-labelledby="timeline-title">
      <header class="pane-head">
        <h2 id="timeline-title">{text.title}</h2>
        <p>{text.span}</p>
        <Quota used={current?.used ?? 0} />
      </header>
      <Plot checks={checks} index={index} limits={limits} onIndex={onIndex} />
      <div class="controls">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => {
            onIndex(index - 1);
          }}
        >
          {text.previous}
        </button>
        <button
          type="button"
          disabled={index >= checks.length - 1}
          onClick={() => {
            onIndex(index + 1);
          }}
        >
          {text.next}
        </button>
        <button type="button" class="primary" aria-pressed={playing} onClick={props.onPlay}>
          {playing ? text.pause : text.play}
        </button>
        <button
          type="button"
          disabled={nextAlert === undefined || nextAlert === index}
          onClick={() => {
            if (nextAlert !== undefined) onIndex(nextAlert);
          }}
        >
          {text.nextAlert}
        </button>
        <span class="controls-gap" />
        <button type="button" aria-pressed={cut} onClick={props.onCut}>
          {cut ? text.restore : text.cut}
        </button>
        <button type="button" onClick={props.onRedraw}>
          {text.redraw}
        </button>
      </div>
      <Table checks={checks} index={index} />
    </section>
  );
}

function Quota({ used }: { used: number }) {
  const { copy } = useLocale();
  return (
    <p class="quota">
      <span>{fill(copy.timeline.quota, { used, quota: QUOTA })}</span>
      <span class="quota-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (100 * used) / QUOTA)}%` }} />
      </span>
    </p>
  );
}

function Plot({
  checks,
  index,
  limits,
  onIndex,
}: Pick<Props, "checks" | "index" | "limits" | "onIndex">) {
  const { lang, copy } = useLocale();
  const text = copy.timeline;
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box, 1240);
  const [hover, setHover] = useState<number | null>(null);

  const first = checks[0]?.at ?? 0;
  const last = checks.at(-1)?.at ?? first + DAY;
  const known = checks.flatMap(({ reading }) => (reading.bound === null ? [] : [reading.bound]));
  const low = Math.min(...known, limits.target);
  const high = Math.max(...known, limits.target);
  const pad = Math.max(20, (high - low) * 0.12);
  const inner = Math.max(120, width - LEFT - RIGHT);
  const x = (at: Instant) => LEFT + (inner * (at - first)) / Math.max(DAY, last - first);
  const y = (value: number) =>
    TOP + ((HEIGHT - TOP - 6) * (high + pad - value)) / (high - low + 2 * pad);
  const cost = (check: Check | undefined) => check?.reading.total ?? check?.reading.bound ?? null;

  const current = checks[index];
  const shown = checks[hover ?? index];
  const gaps = blindSpans(checks);
  const nearest = (clientX: number): number => {
    const left = box.current?.getBoundingClientRect().left ?? 0;
    const target = clientX - left;
    let best = 0;
    checks.forEach((check, i) => {
      const distance = Math.abs(x(check.at) - target);
      if (distance < Math.abs(x(checks[best]?.at ?? first) - target)) best = i;
    });
    return best;
  };
  const step = Math.ceil((92 * (last - first)) / DAY / inner / 5) * 5;
  const days = Array.from(
    { length: Math.floor((last - first) / DAY / step) + 1 },
    (_, i) => first + i * step * DAY,
  );

  return (
    <div class="plot" ref={box}>
      <svg
        width={width}
        height={HEIGHT + AXIS}
        role="slider"
        tabIndex={0}
        aria-label={text.slider}
        aria-valuemin={1}
        aria-valuemax={checks.length}
        aria-valuenow={index + 1}
        aria-valuetext={describe(current)}
        onKeyDown={(event) => {
          const change = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
          if (!change) return;
          event.preventDefault();
          onIndex(Math.min(checks.length - 1, Math.max(0, index + change)));
        }}
        onPointerDown={(event) => {
          followPointer(event, ({ clientX }) => {
            onIndex(nearest(clientX));
          });
        }}
        onPointerMove={(event) => {
          setHover(nearest(event.clientX));
        }}
        onPointerLeave={() => {
          setHover(null);
        }}
      >
        <defs>
          <pattern
            id="hatch"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line class="hatch-line" x1="0" y1="0" x2="0" y2="6" />
          </pattern>
        </defs>
        {gaps.map(([from, to]) => (
          <g key={from}>
            <rect
              x={x(from)}
              y={TOP}
              width={x(to) - x(from)}
              height={HEIGHT - TOP}
              fill="url(#hatch)"
            />
            <text class="plot-gap" x={(x(from) + x(to)) / 2} y={HEIGHT - 8}>
              {text.gap}
            </text>
          </g>
        ))}
        {limits.ceiling <= high + pad ? (
          <Level
            at={y(limits.ceiling)}
            width={width}
            label={text.ceiling}
            value={limits.ceiling}
            dashed
          />
        ) : null}
        <path class="cost-ahead" d={steps(checks.slice(index), x, y)} />
        <path class="cost" d={steps(checks.slice(0, index + 1), x, y)} />
        <Level at={y(limits.target)} width={width} label={text.target} value={limits.target} />
        {checks.map((check) => (
          <line
            class="tick"
            key={check.at}
            x1={x(check.at)}
            x2={x(check.at)}
            y1={HEIGHT}
            y2={HEIGHT + (check.reading.outcome === "blind" ? 2 : 5)}
          />
        ))}
        {current ? (
          <g class="cursor">
            <line x1={x(current.at)} x2={x(current.at)} y1={TOP - 6} y2={HEIGHT + 5} />
            <circle cx={x(current.at)} cy={y(cost(current) ?? limits.target)} r="4.5" />
          </g>
        ) : null}
        {checks.map((check) =>
          check.facts ? (
            <rect
              class="alert-mark"
              key={check.at}
              x={x(check.at) - 5}
              y={y(cost(check) ?? limits.target) - 5}
              width="10"
              height="10"
            />
          ) : null,
        )}
        <line class="axis" x1={LEFT} x2={width - RIGHT} y1={HEIGHT} y2={HEIGHT} />
        {days.map((at) => (
          <text
            class="axis-label"
            key={at}
            x={x(at)}
            y={HEIGHT + 18}
            data-edge={at === first ? "start" : x(at) > width - 40 ? "end" : undefined}
          >
            {dayMonth(localDay(at), lang)}
          </text>
        ))}
      </svg>
      <p class="plot-readout">{describe(shown)}</p>
    </div>
  );

  function describe(check: Check | undefined): string {
    if (!check) return "";
    const total = cost(check);
    const said = copy.decision[check.reading.outcome];
    const when = moment(check.at, lang);
    return total === null ? `${when}. ${said}.` : `${when}. ${money(total, lang)}. ${said}.`;
  }
}

interface LevelProps {
  at: number;
  width: number;
  label: string;
  value: number;
  dashed?: boolean;
}

function Level({ at, width, label, value, dashed = false }: LevelProps) {
  const { lang } = useLocale();
  return (
    <g class={dashed ? "level level-dashed" : "level"}>
      <line x1={LEFT} x2={width - RIGHT} y1={at} y2={at} />
      <text x={LEFT - 8} y={at - 2}>
        {label}
      </text>
      <text x={LEFT - 8} y={at + 10}>
        {integer(value, lang)}
      </text>
    </g>
  );
}

/** Degraus: o preço vale até a leitura seguinte, e a linha quebra quando não houve leitura. */
function steps(
  checks: readonly Check[],
  x: (at: Instant) => number,
  y: (value: number) => number,
): string {
  let path = "";
  let open = false;
  for (const { at, reading } of checks) {
    if (reading.bound === null) {
      open = false;
      continue;
    }
    const value = y(reading.total ?? reading.bound).toFixed(1);
    path += open ? `H${x(at).toFixed(1)}V${value}` : `M${x(at).toFixed(1)} ${value}`;
    open = true;
  }
  return path;
}

function blindSpans(checks: readonly Check[]): [Instant, Instant][] {
  const spans: [Instant, Instant][] = [];
  let lastRead: Instant | null = null;
  let blind = false;
  for (const { at, reading } of checks) {
    if (reading.outcome === "blind") blind = true;
    else {
      if (blind && lastRead !== null) spans.push([lastRead, at]);
      blind = false;
      lastRead = at;
    }
  }
  const end = checks.at(-1)?.at;
  if (blind && lastRead !== null && end !== undefined) spans.push([lastRead, end]);
  return spans;
}

function Table({ checks, index }: { checks: readonly Check[]; index: number }) {
  const { lang, copy } = useLocale();
  const { columns, table } = copy.timeline;
  const [open, setOpen] = useState(false);
  return (
    <details
      class="readings"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>{table}</summary>
      {open ? (
        <div class="scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{columns.when}</th>
                <th scope="col">{columns.cost}</th>
                <th scope="col">{columns.depart}</th>
                <th scope="col">{columns.outcome}</th>
                <th scope="col">{columns.stopped}</th>
                <th scope="col">{columns.searches}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map(({ at, reading }, i) => (
                <tr key={at} data-outcome={reading.outcome} aria-current={i === index}>
                  <td>{moment(at, lang)}</td>
                  <td>
                    {reading.bound === null ? "" : money(reading.total ?? reading.bound, lang)}
                  </td>
                  <td>{reading.depart === null ? "" : formatDate(reading.depart, lang)}</td>
                  <td>{copy.decision[reading.outcome]}</td>
                  <td>{reading.stoppedBy ? copy.decision.gates[reading.stoppedBy] : ""}</td>
                  <td>{reading.searches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}
