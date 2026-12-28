/**
 * Calendário de preços com a linha da meta.
 *
 * Cada linha é uma semana e a meta é o eixo: o que custa mais sobe a partir dela em cinza, o que
 * cabe na meta desce em magenta. A escala é a mesma em todas as semanas.
 */

import { useMemo, useState } from "preact/hooks";
import type { CalendarDay } from "../demo";
import { parts, weekday, type Day } from "../engine/dates";
import { AIRLINES, MESSAGES, type Lang } from "../engine/spec";
import type { Reading, Watch } from "../engine/types";
import { fill, formatDate, integer, moment, money, plural } from "../format";
import { useLocale } from "../i18n";
import { followPointer } from "./hooks";

export interface Domain {
  low: number;
  high: number;
}

interface Props {
  watch: Watch;
  days: readonly CalendarDay[];
  reading: Reading;
  /** Quando a leitura falhou: a hora do calendário que está na tela. */
  staleSince: number | null;
  domain: Domain;
  onTarget: (target: number) => void;
}

const STEP = 10;
const ARROWS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

export function Calendar({ watch, days, reading, staleSince, domain, onTarget }: Props) {
  const { lang, copy } = useLocale();
  const text = copy.calendar;
  const [active, setActive] = useState<Day | null>(null);
  const chosen = staleSince === null ? reading.depart : null;
  const exact = chosen === null ? null : reading.total;
  // Depois da confirmação, o dia escolhido mostra o custo exato no lugar do mínimo.
  const shownDays = useMemo(
    () =>
      days.map((day) => (exact !== null && day.depart === chosen ? { ...day, bound: exact } : day)),
    [days, chosen, exact],
  );
  const byDay = useMemo(() => new Map(shownDays.map((day) => [day.depart, day])), [shownDays]);
  const cheapest = shownDays.reduce((best, day) => (day.bound < best.bound ? day : best));
  const shown = byDay.get(active ?? chosen ?? cheapest.depart) ?? cheapest;
  const weeks = weekStarts(watch.departFrom, watch.departTo);
  const months = weeks.map((monday, row) => monthOf(monday, row, watch.departFrom, lang));
  // A alça da meta fica na primeira semana sem nome de mês, para um não cobrir o outro.
  const handleRow = Math.max(0, months.indexOf(""));

  const place = (value: number): number => {
    const share = (domain.high - value) / (domain.high - domain.low);
    return Math.round(Math.min(1, Math.max(0, share)) * 1000) / 10;
  };
  const targetAt = place(watch.target);
  const under = shownDays.filter((day) => day.bound <= watch.target).length;

  const drag = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const plot = event.currentTarget.closest(".week")?.querySelector(".week-plot");
    if (!plot) return;
    const box = plot.getBoundingClientRect();
    event.preventDefault();
    followPointer(event, ({ clientY }) => {
      const share = (clientY - box.top) / box.height;
      const value = domain.high - share * (domain.high - domain.low);
      onTarget(Math.round(value / STEP) * STEP);
    });
  };
  const nudge = (event: KeyboardEvent) => {
    const change = { ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP }[
      event.key
    ];
    if (!change) return;
    event.preventDefault();
    onTarget(watch.target + change);
  };
  const walk = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
    const change = ARROWS[event.key];
    if (!change || !byDay.has(shown.depart + change)) return;
    event.preventDefault();
    const next = shown.depart + change;
    setActive(next);
    event.currentTarget
      .closest(".calendar")
      ?.querySelector<HTMLElement>(`[data-day="${next}"]`)
      ?.focus();
  };

  return (
    <section class="calendar" aria-labelledby="calendar-title" data-stale={staleSince !== null}>
      <header class="pane-head">
        <h2 id="calendar-title">{text.title}</h2>
        <p>{text.hint}</p>
      </header>
      <div class="week-names" aria-hidden="true">
        {MESSAGES[lang].weekdays.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div class="weeks">
        {weeks.map((monday, row) => (
          <div class="week" key={monday}>
            <span class="week-month">{months[row]}</span>
            <div class="week-plot">
              {Array.from({ length: 7 }, (_, column) => {
                const day = byDay.get(monday + column);
                if (!day) return <span class="day-off" key={column} />;
                const price = place(day.bound);
                const inside = day.bound <= watch.target;
                return (
                  <button
                    type="button"
                    class="day"
                    key={column}
                    data-day={day.depart}
                    data-under={inside}
                    data-chosen={day.depart === chosen}
                    tabIndex={day.depart === shown.depart ? 0 : -1}
                    aria-label={fill(text.cell, {
                      depart: formatDate(day.depart, lang),
                      total: money(day.bound, lang),
                    })}
                    onPointerEnter={() => {
                      setActive(day.depart);
                    }}
                    onPointerLeave={() => {
                      setActive(null);
                    }}
                    onFocus={() => {
                      setActive(day.depart);
                    }}
                    onKeyDown={walk}
                  >
                    <span
                      class="day-gap"
                      style={{
                        top: `${Math.min(price, targetAt)}%`,
                        height: `${Math.abs(price - targetAt)}%`,
                      }}
                    />
                    <span class="day-price" style={{ top: `${price}%` }} />
                  </button>
                );
              })}
              <span class="week-target" style={{ top: `${targetAt}%` }} onPointerDown={drag} />
            </div>
            <div class="week-labels" aria-hidden="true">
              {Array.from({ length: 7 }, (_, column) => {
                const day = byDay.get(monday + column);
                if (!day) return <span key={column} />;
                return (
                  <span
                    key={column}
                    data-under={day.bound <= watch.target}
                    data-chosen={day.depart === chosen}
                  >
                    <i>{parts(day.depart).day}</i> {integer(day.bound, lang)}
                  </span>
                );
              })}
            </div>
            {row === handleRow ? (
              <span
                class="target-handle"
                role="slider"
                tabIndex={0}
                aria-label={text.handle}
                aria-orientation="vertical"
                aria-valuemin={domain.low}
                aria-valuemax={domain.high}
                aria-valuenow={watch.target}
                aria-valuetext={money(watch.target, lang)}
                style={{ "--at": targetAt / 100 }}
                onPointerDown={drag}
                onKeyDown={nudge}
              >
                {integer(watch.target, lang)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <footer class="calendar-foot">
        <p class="readout">
          <strong>
            {shown.comeback === null
              ? fill(text.oneWay, { depart: formatDate(shown.depart, lang) })
              : fill(text.round, {
                  depart: formatDate(shown.depart, lang),
                  comeback: formatDate(shown.comeback, lang),
                })}
          </strong>{" "}
          {shown.depart === chosen && reading.total !== null && reading.airline
            ? fill(text.exactTotal, {
                total: money(reading.total, lang),
                airline: airlineName(reading.airline),
              })
            : fill(text.fromTotal, { total: money(shown.bound, lang) })}
          <span class="readout-parts">
            {watch.bags === 0
              ? text.partsNoBag
              : fill(text.parts, {
                  fare: money(shown.fare, lang),
                  bags: money(shown.bound - shown.fare, lang),
                })}
          </span>
        </p>
        <p class="legend">
          {staleSince === null ? (
            <>
              <span class="key key-over">{text.above}</span>
              <span class="key key-under">{text.under}</span>
              <span class="legend-count">{plural(text.count, under)}</span>
            </>
          ) : (
            fill(text.stale, { when: moment(staleSince, lang) })
          )}
        </p>
      </footer>
    </section>
  );
}

const airlineName = (code: string): string => AIRLINES[code] ?? code;

function weekStarts(first: Day, last: Day): Day[] {
  const mondays: Day[] = [];
  for (let monday = first - weekday(first); monday <= last; monday += 7) mondays.push(monday);
  return mondays;
}

/** O mês aparece na primeira semana e sempre que muda. */
function monthOf(monday: Day, row: number, first: Day, lang: Lang): string {
  const names = MESSAGES[lang].months;
  if (row === 0) return names[parts(first).month - 1] ?? "";
  const sunday = parts(monday + 6);
  return sunday.month === parts(monday - 1).month ? "" : (names[sunday.month - 1] ?? "");
}
