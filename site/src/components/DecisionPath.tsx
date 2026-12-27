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
const HEIGHT = 210;
const FIRST = 96;
const GAP = 168;
const START = 34;
const DROP = 26;

const gateX = (gate: number): number => FIRST + gate * GAP;
const pathY = (x: number): number => START + ((x - FIRST) / GAP) * DROP;

export function DecisionPath({ check, number }: { check: Check; number: number }) {
  const { copy } = useLocale();
  const { decide, decision } = copy;
  const stopped = stoppedBy(check.decision);
  const stop = stopped ? ORDER.indexOf(stopped) : ORDER.length;
  const runway = gateX(ORDER.length) - 40;
  const end = stop < ORDER.length ? gateX(stop) : runway;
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
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
          <line class="ground" x1="0" x2={WIDTH} y1={HEIGHT - 22} y2={HEIGHT - 22} />
          {ORDER.map((id, i) => (
            <g key={id} class="fix" data-reached={i <= stop}>
              <line x1={gateX(i)} x2={gateX(i)} y1={pathY(gateX(i)) + 8} y2={HEIGHT - 22} />
              <text x={gateX(i) + 7} y={HEIGHT - 32}>
                {decision.gates[id]}
              </text>
              <rect x={gateX(i) - 4} y={pathY(gateX(i)) - 4} width="8" height="8" />
            </g>
          ))}
          <path class="glide-plan" d={`M0 ${pathY(0)}L${runway} ${pathY(runway)}`} />
          <path
            class="glide"
            data-outcome={check.reading.outcome}
            d={`M0 ${pathY(0)}L${end} ${pathY(end)}`}
          />
          {stop < ORDER.length ? (
            <>
              <path
                class="missed"
                d={`M${end} ${pathY(end)}C${end + 40} ${pathY(end) + 8} ${end + 60} ${pathY(end) - 34} ${end + 120} ${Math.max(14, pathY(end) - 58)}`}
              />
              <text class="missed-label" x={end + 126} y={Math.max(18, pathY(end) - 54)}>
                {decide.away}
              </text>
            </>
          ) : null}
          <g class="runway" data-on={stop === ORDER.length}>
            <path d={`M${runway} ${pathY(runway)}V${HEIGHT - 22}`} />
            <rect x={runway} y={HEIGHT - 26} width={WIDTH - runway} height="8" />
            <text x={runway + 8} y={HEIGHT - 34}>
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
