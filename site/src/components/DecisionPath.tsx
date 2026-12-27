/**
 * As cinco travas desenhadas como o perfil de uma aproximação: a leitura desce de trava em trava
 * até chegar à pessoa, ou arremete e vira silêncio.
 */

import type { Check } from "../demo";
import { stoppedBy } from "../engine/rule";
import type { GateId } from "../engine/types";
import { RULE } from "../engine/spec";
import { fill } from "../format";
import { useLocale } from "../i18n";

const ORDER: readonly GateId[] = ["reading", "ceiling", "reason", "novelty", "confirmed"];
const WIDTH = 1000;
const GROUND = 176;
const START = 18;
const RUNWAY = 936;
const FIRST = 60;
const GAP = 172;

const gateX = (gate: number): number => FIRST + gate * GAP;
const pathY = (x: number): number => START + ((GROUND - START) * x) / RUNWAY;

export function DecisionPath({ check, number }: { check: Check; number: number }) {
  const { copy } = useLocale();
  const { decide, decision } = copy;
  const stopped = stoppedBy(check.decision);
  const stop = stopped ? ORDER.indexOf(stopped) : ORDER.length;
  const landed = stop === ORDER.length;
  const end = landed ? RUNWAY : gateX(stop);
  const values = {
    drop: RULE.minDropPct,
    quantile: RULE.lowQuantilePct,
    readings: RULE.lowMinReadings,
    days: RULE.lastCallDays,
    rearm: RULE.rearmHours,
  };

  return (
    <section class="band decide" id="decisao" aria-labelledby="decide-title">
      <h2 id="decide-title">{decide.title}</h2>
      <p class="lead">{decide.text}</p>
      <figure class="path">
        <figcaption>
          {fill(decide.chart, { n: number })}: {decision[check.reading.outcome].toLowerCase()}
        </figcaption>
        <svg viewBox={`0 0 ${WIDTH} ${GROUND + 4}`} aria-hidden="true">
          <line class="ground" x1="0" x2={WIDTH} y1={GROUND} y2={GROUND} />
          <path class="glide-plan" d={`M0 ${pathY(0)}L${RUNWAY} ${GROUND}`} />
          {ORDER.map((id, i) => (
            <line
              key={id}
              class="fix"
              x1={gateX(i)}
              x2={gateX(i)}
              y1={pathY(gateX(i))}
              y2={GROUND + 4}
            />
          ))}
          <path
            class="glide"
            data-outcome={check.reading.outcome}
            d={`M0 ${pathY(0)}L${end} ${pathY(end)}`}
          />
          {landed ? null : (
            <>
              <path class="missed" d={missedPath(end)} />
              <text x={end + 128} y={Math.max(14, pathY(end) - 46)}>
                {decide.away}
              </text>
            </>
          )}
          {ORDER.map((id, i) => (
            <rect
              key={id}
              class="fix-mark"
              data-state={i < stop ? "pass" : i === stop ? "stop" : "ahead"}
              x={gateX(i) - 4.5}
              y={pathY(gateX(i)) - 4.5}
              width="9"
              height="9"
            />
          ))}
          <g class="runway" data-on={landed}>
            <rect x={RUNWAY} y={GROUND - 4} width={WIDTH - RUNWAY} height="8" />
            <text x={WIDTH} y={GROUND - 12}>
              {decide.out}
            </text>
          </g>
        </svg>
      </figure>
      <ol class="gate-list">
        {decide.steps.map((step, i) => (
          <li key={step.name} data-here={i === stop}>
            <h3>{step.name}</h3>
            <p>{fill(step.text, values)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Arremetida: sai da trava onde a leitura parou e volta a subir. */
function missedPath(x: number): string {
  const y = pathY(x);
  return `M${x} ${y}C${x + 34} ${y + 8} ${x + 56} ${y - 26} ${x + 122} ${Math.max(10, y - 50)}`;
}
