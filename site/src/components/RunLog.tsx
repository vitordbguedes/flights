/** Cada execução real da versão 1 é um traço na linha do seu resultado. */

import { useRef } from "preact/hooks";
import { DAY, HOUR, type Instant } from "../engine/dates";
import { BLACKOUTS, RUNS, type Run } from "../evidence";
import { dayMonth, fill, integer, localDay } from "../format";
import { useLocale } from "../i18n";
import { useWidth } from "./hooks";

const LANE = 26;
const TOP = 26;
const LANES: readonly Run["result"][] = ["alerta", "silencio", "falha"];

export function RunLog() {
  const { lang, copy } = useLocale();
  const text = copy.evidence.v1;
  const box = useRef<HTMLDivElement>(null);
  const width = useWidth(box, 860);
  const left = 74;
  const first = Math.floor((RUNS[0]?.at ?? 0) / DAY) * DAY + 3 * HOUR;
  const last = (Math.floor((RUNS.at(-1)?.at ?? 0) / DAY) + 1) * DAY + 3 * HOUR;
  const x = (at: Instant) => left + ((width - left - 4) * (at - first)) / (last - first);
  const names = [text.lanes.alert, text.lanes.silence, text.lanes.failure];
  const bottom = TOP + LANES.length * LANE;
  const every = width < 560 ? 3 : 1;
  const days = Array.from({ length: Math.round((last - first) / DAY) }, (_, i) => i).filter(
    (day) => day % every === 0,
  );
  const summary = LANES.map(
    (lane, i) => `${names[i] ?? ""}: ${RUNS.filter((run) => run.result === lane).length}`,
  ).join("; ");

  return (
    <figure class="runlog" ref={box}>
      <svg width={width} height={bottom + 24} role="img" aria-label={summary}>
        <defs>
          <pattern
            id="hatch-log"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line class="hatch-line" x1="0" y1="0" x2="0" y2="6" />
          </pattern>
        </defs>
        {BLACKOUTS.map((gap) => (
          <g key={gap.from}>
            <rect
              x={x(gap.from) + 2}
              y={TOP}
              width={x(gap.to) - x(gap.from) - 4}
              height={bottom - TOP}
              fill="url(#hatch-log)"
            />
            <text class="gap-label" x={(x(gap.from) + x(gap.to)) / 2} y={TOP - 9}>
              {gap.hours < 48
                ? fill(text.gapSyntax, { h: integer(gap.hours, lang) })
                : fill(text.gapQuota, { d: integer(Math.floor(gap.hours / 24), lang) })}
            </text>
          </g>
        ))}
        {LANES.map((lane, i) => (
          <g key={lane}>
            <line class="lane" x1={left} x2={width} y1={TOP + i * LANE} y2={TOP + i * LANE} />
            <text class="lane-label" x={0} y={TOP + i * LANE + 17}>
              {names[i]}
            </text>
          </g>
        ))}
        <line class="lane" x1={left} x2={width} y1={bottom} y2={bottom} />
        {RUNS.map((run) => (
          <rect
            key={run.at}
            class="run"
            data-result={run.result}
            x={x(run.at) - 1.5}
            y={TOP + LANES.indexOf(run.result) * LANE + 5}
            width="3"
            height={LANE - 10}
          />
        ))}
        {days.map((day) => (
          <text class="axis-label" key={day} x={x(first + (day + 0.5) * DAY)} y={bottom + 17}>
            {dayMonth(localDay(first + day * DAY + HOUR), lang)}
          </text>
        ))}
      </svg>
    </figure>
  );
}
