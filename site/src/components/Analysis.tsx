/** A página de análise: de onde vêm os números e o que eles aguentam. */

import cadence from "@spec/cadence.json";
import calibration from "@data/analise/calibracao.json";
import market from "@data/analise/mercado.json";
import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { MESSAGES } from "../engine/spec";
import { BACKTEST, IDLE_RUNS, RUNS, type PolicyId } from "../evidence";
import { clock, dayMonth, decimal, fill, integer, localDay } from "../format";
import { useLocale } from "../i18n";
import { repositoryFile } from "../project";
import { PolicyRanges } from "./PolicyRanges";
import { RunLog } from "./RunLog";
import { ByLine } from "./Signature";

export function Analysis() {
  const { lang, copy } = useLocale();
  const { analysis } = copy;
  return (
    <main id="analise">
      <header class="hero">
        <div class="hero-title">
          <h1>{analysis.title}</h1>
          <ByLine />
        </div>
        <p>{analysis.text}</p>
      </header>
      <Part title={analysis.market.title} text={analysis.market.text}>
        <Calibration />
        <p class="reading">
          {fill(analysis.market.spread, { share: integer(market.dentro_da_rota.media_pct, lang) })}
        </p>
      </Part>
      <Part
        title={analysis.compare.title}
        text={fill(analysis.compare.text, { n: integer(BACKTEST.principal.viagens, lang) })}
      >
        <PolicyRanges />
        <Scenarios />
      </Part>
      <Part
        title={analysis.params.title}
        text={fill(analysis.params.text, { n: integer(BACKTEST.parametros.viagens, lang) })}
      >
        <Parameters />
        <p class="reading">{analysis.params.reading}</p>
      </Part>
      <Part title={analysis.quota.title} text={analysis.quota.text}>
        <p class="formula">{analysis.quota.formula}</p>
        <Cadence />
      </Part>
      <Part
        title={analysis.first.title}
        text={fill(analysis.first.text, {
          runs: RUNS.length + IDLE_RUNS,
          logged: RUNS.length,
          idle: IDLE_RUNS,
        })}
      >
        <RunLog />
        <RunTable />
      </Part>
      <Part title={analysis.unknown.title}>
        <ul class="plain">
          {analysis.unknown.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Part>
      <Part title={analysis.sources}>
        <Sources />
      </Part>
    </main>
  );
}

interface PartProps {
  title: string;
  text?: string;
  children: ComponentChildren;
}

function Part({ title, text, children }: PartProps) {
  return (
    <section class="band part">
      <h2>{title}</h2>
      {text ? <p class="lead">{text}</p> : null}
      {children}
    </section>
  );
}

type RowId = keyof typeof calibration.linhas;

const PERCENT_ROWS: ReadonlySet<RowId> = new Set(["cross21", "cross14", "cross7"]);

function Calibration() {
  const { lang, copy } = useLocale();
  const text = copy.analysis.market;
  const rows = Object.entries(calibration.linhas) as [
    RowId,
    {
      referencia: number | string;
      simulador: number;
      menor?: number;
      maior?: number;
      fonte: string;
    },
  ][];
  const show = (value: number): string =>
    decimal(value, lang, Number.isInteger(value) ? 0 : value < 1 || value === 2.04 ? 2 : 1);
  const reference = (row: (typeof rows)[number][1]): string => {
    if (typeof row.referencia === "string") {
      return text.approx[row.referencia as keyof typeof text.approx];
    }
    if (row.menor === undefined || row.maior === undefined) return show(row.referencia);
    return `${show(row.referencia)} (${show(row.menor)} / ${show(row.maior)})`;
  };
  return (
    <div class="scroll wide-table">
      <table class="data">
        <thead>
          <tr>
            <th scope="col">{text.columns.what}</th>
            <th scope="col">{text.columns.target}</th>
            <th scope="col">{text.columns.got}</th>
            <th scope="col">{text.columns.source}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([id, row]) => (
            <tr key={id}>
              <th scope="row">{text.rows[id]}</th>
              <td>{reference(row)}</td>
              <td>{PERCENT_ROWS.has(id) ? `${row.simulador}%` : show(row.simulador)}</td>
              <td>
                {row.fonte.startsWith("http") ? <a href={row.fonte}>Williams (2020)</a> : "ANAC"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const COMPARED: readonly PolicyId[] = ["versao_1", "todo_dia", "versao_2", "melhor"];

function Scenarios() {
  const { lang, copy } = useLocale();
  const text = copy.analysis.compare;
  const policies = copy.evidence.backtest.policies;
  return (
    <div class="subpart">
      <h3>{text.scenarios}</h3>
      <p class="lead">{fill(text.scenarioText, { n: integer(BACKTEST.cenarios_viagens, lang) })}</p>
      <div class="scroll wide-table">
        <table class="data">
          <thead>
            <tr>
              <td />
              {COMPARED.map((id) => (
                <th scope="col" key={id} data-policy={id}>
                  {policies[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.entries(BACKTEST.cenarios).map(([name, result]) => (
              <tr key={name}>
                <th scope="row">{text.names[name as keyof typeof text.names]}</th>
                {COMPARED.map((id) => (
                  <td key={id} data-policy={id}>
                    {decimal(result[id].media, lang)}
                    <small> ± {decimal(result[id].margem_95, lang)}</small>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p class="note">{text.margin}</p>
    </div>
  );
}

const PARAM_LOW = -1.5;
const PARAM_HIGH = 3.5;

function Parameters() {
  const { lang, copy } = useLocale();
  const text = copy.analysis.params;
  const names = text.names;
  const place = (value: number): string =>
    `${(100 * (value - PARAM_LOW)) / (PARAM_HIGH - PARAM_LOW)}%`;
  const label = (id: string): string => {
    if (id === "sem aviso de preço baixo") return names.noLow;
    if (id === "compra só na meta ou no prazo") return names.onlyTarget;
    const [name = "", value = ""] = id.split("=");
    return fill(names[name as keyof typeof names], { v: value });
  };
  const rows = Object.entries(BACKTEST.parametros.variantes)
    .filter(([id]) => id !== "padrão")
    .map(([id, row]) => ({ id, gap: row.diferenca, margin: row.diferenca_margem_95 }));
  return (
    <figure class="params">
      <div class="params-axis" aria-hidden="true">
        <span />
        <span>
          {[-1, 0, 1, 2, 3].map((mark) => (
            <i key={mark} style={{ left: place(mark) }}>
              {mark > 0 ? `+${mark}` : mark}
            </i>
          ))}
        </span>
        <span />
      </div>
      <ul>
        {rows.map(({ id, gap, margin }) => (
          <li key={id} data-worse={gap - margin > 0}>
            <span>{label(id)}</span>
            <span class="params-plot" aria-hidden="true">
              <i class="params-zero" style={{ left: place(0) }} />
              <i
                class="params-range"
                style={{
                  left: place(gap - margin),
                  right: `calc(100% - ${place(gap + margin)})`,
                }}
              />
              <i class="params-dot" style={{ left: place(gap) }} />
            </span>
            <span>
              {gap > 0 ? "+" : ""}
              {decimal(gap, lang, 2)}
            </span>
          </li>
        ))}
      </ul>
      <figcaption>
        <strong>{copy.evidence.backtest.simulated}</strong> {text.axis}
      </figcaption>
    </figure>
  );
}

const BIN_HOURS = 2;

function Cadence() {
  const { lang, copy } = useLocale();
  const text = copy.analysis.quota;
  const hours = [...cadence.intervalos_horas].sort((a, b) => a - b);
  const half = hours.length / 2;
  const median = ((hours[Math.ceil(half) - 1] ?? 0) + (hours[Math.floor(half)] ?? 0)) / 2;
  const longest = hours.at(-1) ?? 0;
  const bins = Array.from({ length: Math.ceil(longest / BIN_HOURS) }, (_, i) => ({
    from: i * BIN_HOURS,
    count: hours.filter((h) => h >= i * BIN_HOURS && h < (i + 1) * BIN_HOURS).length,
  }));
  const top = Math.max(...bins.map((bin) => bin.count));
  return (
    <div class="subpart">
      <p class="reading">
        {fill(text.cadence, { median: decimal(median, lang), max: integer(longest, lang) })}
      </p>
      <figure class="cadence">
        <div class="cadence-bars" role="img" aria-label={text.axis}>
          {bins.map((bin) => (
            <span
              key={bin.from}
              title={`${bin.from}–${bin.from + BIN_HOURS} h: ${bin.count}`}
              style={{ height: `${(100 * bin.count) / top}%` }}
              data-count={bin.count || undefined}
            />
          ))}
          <b style={{ left: `${(100 * 2) / (bins.length * BIN_HOURS)}%` }}>{text.asked}</b>
        </div>
        <div class="cadence-axis" aria-hidden="true">
          {bins
            .filter((_, i) => i % 3 === 0)
            .map((bin) => (
              <span
                key={bin.from}
                style={{ left: `${(100 * bin.from) / (bins.length * BIN_HOURS)}%` }}
              >
                {bin.from}
              </span>
            ))}
        </div>
        <figcaption>{text.axis}</figcaption>
      </figure>
    </div>
  );
}

function RunTable() {
  const { lang, copy } = useLocale();
  const text = copy.analysis.first;
  const lanes = copy.evidence.v1.lanes;
  const names = { alerta: lanes.alert, silencio: lanes.silence, falha: lanes.failure };
  const [open, setOpen] = useState(false);
  return (
    <details
      class="readings"
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>{fill(text.show, { n: RUNS.length })}</summary>
      {open ? (
        <div class="scroll" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{text.columns.when}</th>
                <th scope="col">{text.columns.trigger}</th>
                <th scope="col">{text.columns.result}</th>
                <th scope="col">{text.columns.cause}</th>
              </tr>
            </thead>
            <tbody>
              {RUNS.map((run) => (
                <tr key={run.at}>
                  <td>
                    {dayMonth(localDay(run.at), lang)}, {clock(run.at)}
                  </td>
                  <td>{text.triggers[run.trigger]}</td>
                  <td>{names[run.result]}</td>
                  <td>{run.cause ? text.causes[run.cause] : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </details>
  );
}

const ANAC_SOURCE =
  "https://github.com/ivadivad/voos-em-numeros/tree/47e0b13a48152036537dfb2efff877876f25e2d8";

const SOURCES: readonly { href: string; label: string }[] = [
  {
    href: "https://cowles.yale.edu/sites/default/files/2022-09/d2103-r.pdf",
    label: "Williams, K. Dynamic Airline Pricing and Seat Availability. Cowles Foundation, 2020",
  },
  {
    href: "https://serpapi.com/google-flights-calendar-api",
    label: "SerpApi, Google Flights Calendar API",
  },
  { href: "https://serpapi.com/pricing", label: "SerpApi, Pricing" },
  {
    href: "https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows",
    label: "GitHub Docs, Events that trigger workflows: schedule",
  },
  { href: "https://ourairports.com/data/", label: "OurAirports" },
];

function Sources() {
  const { lang, copy } = useLocale();
  return (
    <ul class="plain">
      <li>
        <a href={ANAC_SOURCE}>{copy.analysis.anacSource}</a>
      </li>
      {SOURCES.map((source) => (
        <li key={source.href}>
          <a href={source.href}>{source.label}</a>
        </li>
      ))}
      <li>
        <a href={repositoryFile("docs/analise")}>docs/analise</a> (
        {MESSAGES[lang].locale === "pt-BR" ? "GitHub" : "GitHub, PT"})
      </li>
    </ul>
  );
}
