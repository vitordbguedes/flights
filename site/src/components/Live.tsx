/** A vigia real. Aparece sozinha quando o agente publica `live.json`; sem ele, a página não muda. */

import { useEffect, useState } from "preact/hooks";
import { parseDay } from "../engine/dates";
import { MESSAGES } from "../engine/spec";
import type { Outcome } from "../engine/types";
import { decimal, fill, formatDate, integer, moment, money } from "../format";
import { useLocale } from "../i18n";

interface LiveReading {
  at: string;
  outcome: Outcome;
  bound?: number;
  total?: number;
  depart?: string;
}

interface LiveWatch {
  id: string;
  origin: string;
  destination: string;
  origin_name?: string;
  destination_name?: string;
  target: number;
  ceiling: number;
  readings: readonly LiveReading[];
  alerts: readonly { at: string; total: number }[];
}

interface LiveView {
  status: "on";
  generated_at: string;
  usage: { used: number; quota: number };
  watches: readonly LiveWatch[];
}

const isLive = (value: unknown): value is LiveView =>
  typeof value === "object" && value !== null && "status" in value && value.status === "on";

export function Live() {
  const { lang, copy } = useLocale();
  const [view, setView] = useState<LiveView | null>(null);

  useEffect(() => {
    const request = new AbortController();
    fetch("./live.json", { signal: request.signal, cache: "no-cache" })
      .then((response) => (response.ok ? (response.json() as Promise<unknown>) : null))
      .then((value) => {
        if (isLive(value)) setView(value);
      })
      .catch(() => {
        // Sem arquivo ou sem rede, a demonstração já está na tela.
      });
    return () => {
      request.abort();
    };
  }, []);

  if (!view || view.watches.length === 0) return null;
  const text = copy.live;
  return (
    <section class="band live" aria-labelledby="live-title">
      <h2 id="live-title">{text.title}</h2>
      <p class="lead">
        {fill(text.text, { when: moment(Date.parse(view.generated_at), lang) })}{" "}
        {fill(copy.timeline.quota, view.usage)}.
      </p>
      {view.watches.map((watch) => (
        <WatchSummary key={watch.id} watch={watch} />
      ))}
    </section>
  );

  function WatchSummary({ watch }: { watch: LiveWatch }) {
    const priced = watch.readings.filter((reading) => costOf(reading) !== null);
    const last = watch.readings.at(-1);
    const lastCost = last ? costOf(last) : null;
    const lowest = Math.min(...priced.map((reading) => costOf(reading) ?? Infinity));
    return (
      <article>
        <h3>
          {watch.origin_name ?? watch.origin}, {watch.destination_name ?? watch.destination}
        </h3>
        {last ? (
          <dl class="live-facts">
            <Fact label={text.last}>
              {moment(Date.parse(last.at), lang)}. {copy.decision[last.outcome]}
              {lastCost === null ? "" : `. ${money(lastCost, lang)}`}
              {last.depart ? `, ${formatDate(parseDay(last.depart), lang)}` : ""}
            </Fact>
            {priced.length > 0 ? <Fact label={text.lowest}>{money(lowest, lang)}</Fact> : null}
            <Fact label={copy.brief.target}>{money(watch.target, lang)}</Fact>
            <Fact label={text.readings}>{integer(watch.readings.length, lang)}</Fact>
            <Fact label={text.alerts}>{integer(watch.alerts.length, lang)}</Fact>
          </dl>
        ) : (
          <p>{text.empty}</p>
        )}
        {priced.length > 1 ? <Spark watch={watch} readings={priced} /> : null}
      </article>
    );
  }
}

const costOf = (reading: LiveReading): number | null => reading.total ?? reading.bound ?? null;

function Fact({ label, children }: { label: string; children: preact.ComponentChildren }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Spark({ watch, readings }: { watch: LiveWatch; readings: readonly LiveReading[] }) {
  const { lang } = useLocale();
  const points = readings.map((reading) => ({
    at: Date.parse(reading.at),
    cost: costOf(reading) ?? 0,
  }));
  const from = points[0]?.at ?? 0;
  const span = Math.max(1, (points.at(-1)?.at ?? 0) - from);
  const costs = [...points.map((point) => point.cost), watch.target];
  const low = Math.min(...costs);
  const range = Math.max(1, Math.max(...costs) - low);
  const x = (at: number) => (1000 * (at - from)) / span;
  const y = (cost: number) => 8 + 84 * (1 - (cost - low) / range);
  const path = points.map((point, i) => `${i ? "L" : "M"}${x(point.at)} ${y(point.cost)}`).join("");
  return (
    <svg
      class="live-line"
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      role="img"
      aria-label={`${decimal(points.length, lang, 0)}: ${MESSAGES[lang].money.prefix}${low} a ${low + range}`}
    >
      <line x1="0" x2="1000" y1={y(watch.target)} y2={y(watch.target)} />
      <path d={path} />
    </svg>
  );
}
