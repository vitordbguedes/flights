/** Página em que a pessoa usa a regra na própria viagem, com os preços que encontrou. */

import type { ComponentChildren } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { watchFile } from "../config-file";
import type { Check } from "../demo";
import { HOUR, formatDay, parseDay, type Day, type Instant } from "../engine/dates";
import { AIRLINES, CITIES, ROUTES_PERIOD } from "../engine/spec";
import { dayMonth, fill, formatDate, localDay, moment, money, plural } from "../format";
import { useLocale } from "../i18n";
import {
  OTHER,
  airlineName,
  averageFare,
  blankTrip,
  cityCode,
  exampleState,
  inWindow,
  isReady,
  judge,
  loadState,
  reminderFile,
  saveState,
  searchUrl,
  suggestedBag,
  tableFile,
  totalOf,
  type Entry,
  type OwnState,
  type OwnTrip,
  type Verdict,
} from "../own";
import { repositoryFile } from "../project";
import { DecisionPanel } from "./DecisionPanel";
import { useWidth } from "./hooks";

const CITY_NAMES = Object.values(CITIES).sort((a, b) => a.localeCompare(b, "pt"));
const BRASILIA = 3 * HOUR;
/** Datas digitadas pela metade viram anos como 0002: espera a pessoa terminar. */
const FIRST_DAY = parseDay("2020-01-01");

const toInput = (at: Instant): string => new Date(at - BRASILIA).toISOString().slice(0, 16);
const fromInput = (text: string): Instant => Date.parse(`${text}:00Z`) + BRASILIA;

export function OwnWatch({ today }: { today: Day }) {
  const { lang, copy } = useLocale();
  const { own } = copy;
  const [mine, setMine] = useState<OwnState>(
    () => loadState() ?? { trip: blankTrip(today), entries: [] },
  );
  const [saved, setSaved] = useState(true);
  const [example, setExample] = useState<OwnState | null>(null);
  const state = example ?? mine;
  const now = Date.now();
  const verdict = useMemo(() => judge(state, lang, Date.now()), [state, lang]);

  const update = (next: OwnState) => {
    if (example) {
      setExample(next);
      return;
    }
    setMine(next);
    setSaved(saveState(next));
  };

  return (
    <main id="minha-viagem" class="own">
      <header class="own-head">
        <h1>{own.title}</h1>
        <div>
          <p>{own.text}</p>
          <p class="note">{saved ? own.storage : own.noStorage}</p>
          {!verdict && (
            <button
              type="button"
              class="own-try"
              onClick={() => {
                setExample(exampleState(today, Date.now()));
              }}
            >
              {own.verdict.example}
            </button>
          )}
        </div>
      </header>
      {example && (
        <p class="own-example" role="status">
          {own.verdict.exampleNote}
          <button
            type="button"
            onClick={() => {
              setExample(null);
            }}
          >
            {own.verdict.leave}
          </button>
        </p>
      )}
      <div class="plate own-plate">
        <div class="own-forms">
          <TripForm
            trip={state.trip}
            verdict={verdict}
            onTrip={(trip) => {
              update({ ...state, trip });
            }}
          />
          <PriceForm
            key={example ? "exemplo" : "minha"}
            trip={state.trip}
            now={now}
            onEntry={(entry) => {
              update({ ...state, entries: [...state.entries, entry] });
              // No celular a decisão fica abaixo do formulário.
              requestAnimationFrame(() => {
                document.querySelector("#decision-title")?.scrollIntoView({ block: "nearest" });
              });
            }}
          />
        </div>
        {verdict ? (
          <Result verdict={verdict} />
        ) : (
          <section class="decision own-empty">
            <h2>{own.verdict.empty}</h2>
            <p>{own.verdict.emptyText}</p>
          </section>
        )}
      </div>
      {state.entries.length > 0 && (
        <History
          state={state}
          verdict={verdict}
          onRemove={(id) => {
            update({ ...state, entries: state.entries.filter((entry) => entry.id !== id) });
          }}
        />
      )}
      <Tools
        state={state}
        verdict={verdict}
        onClear={() => {
          setExample(null);
          setMine({ trip: blankTrip(today), entries: [] });
          setSaved(saveState(null));
        }}
      />
    </main>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ComponentChildren;
}) {
  return (
    <label class="own-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

interface TripProps {
  trip: OwnTrip;
  verdict: Verdict | null;
  onTrip: (trip: OwnTrip) => void;
}

function TripForm({ trip, verdict, onTrip }: TripProps) {
  const { lang, copy } = useLocale();
  const text = copy.own.trip;
  const average = averageFare(trip);
  const [from, to] = ROUTES_PERIOD;

  const setDay = (value: string, change: (day: Day) => Partial<OwnTrip>) => {
    const day = value ? parseDay(value) : NaN;
    if (day >= FIRST_DAY) onTrip({ ...trip, ...change(day) });
  };
  const limit = (value: number): number | null =>
    Number.isFinite(value) && value > 0 ? Math.round(value) : null;
  const count = (value: number, max: number): number =>
    Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0;

  return (
    <form
      class="own-form"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <h2>{text.title}</h2>
      <datalist id="cidades">
        {CITY_NAMES.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div class="own-fields">
        <Field label={text.origin}>
          <input
            type="text"
            list="cidades"
            maxLength={60}
            placeholder={text.city}
            value={trip.origin}
            onInput={(event) => {
              onTrip({ ...trip, origin: event.currentTarget.value });
            }}
          />
        </Field>
        <Field label={text.destination}>
          <input
            type="text"
            list="cidades"
            maxLength={60}
            placeholder={text.city}
            value={trip.destination}
            onInput={(event) => {
              onTrip({ ...trip, destination: event.currentTarget.value });
            }}
          />
        </Field>
        <Field label={text.from}>
          <input
            type="date"
            value={formatDay(trip.departFrom)}
            onChange={(event) => {
              setDay(event.currentTarget.value, (departFrom) => ({
                departFrom,
                departTo: departFrom + trip.departTo - trip.departFrom,
                buyBy: Math.min(trip.buyBy, departFrom),
              }));
            }}
          />
        </Field>
        <Field label={text.to}>
          <input
            type="date"
            min={formatDay(trip.departFrom)}
            value={formatDay(trip.departTo)}
            onChange={(event) => {
              setDay(event.currentTarget.value, (day) => ({
                departTo: Math.max(trip.departFrom, day),
              }));
            }}
          />
        </Field>
        <Field label={text.stay} hint={text.oneWay}>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={180}
            value={trip.stayDays ?? 0}
            onChange={(event) => {
              onTrip({ ...trip, stayDays: count(event.currentTarget.valueAsNumber, 180) || null });
            }}
          />
        </Field>
        <Field label={text.buyBy}>
          <input
            type="date"
            max={formatDay(trip.departFrom)}
            value={formatDay(trip.buyBy)}
            onChange={(event) => {
              setDay(event.currentTarget.value, (day) => ({
                buyBy: Math.min(trip.departFrom, day),
              }));
            }}
          />
        </Field>
        <Field label={text.bags}>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={5}
            value={trip.bags}
            onChange={(event) => {
              onTrip({ ...trip, bags: count(event.currentTarget.valueAsNumber, 5) });
            }}
          />
        </Field>
        <Field label={text.target} {...(trip.target === null && { hint: text.auto })}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={trip.target ?? ""}
            placeholder={verdict ? String(verdict.limits.target) : ""}
            onChange={(event) => {
              onTrip({ ...trip, target: limit(event.currentTarget.valueAsNumber) });
            }}
          />
        </Field>
        <Field label={text.ceiling} {...(trip.ceiling === null && { hint: text.auto })}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={trip.ceiling ?? ""}
            placeholder={verdict ? String(verdict.limits.ceiling) : ""}
            onChange={(event) => {
              onTrip({ ...trip, ceiling: limit(event.currentTarget.valueAsNumber) });
            }}
          />
        </Field>
      </div>
      <p class="note">{text.hint}</p>
      {average !== null && (
        <p class="note">
          {fill(text.average, {
            fare: money(Math.round(average), lang),
            from: from.split("-").reverse().join("/"),
            to: to.split("-").reverse().join("/"),
          })}
        </p>
      )}
    </form>
  );
}

interface PriceProps {
  trip: OwnTrip;
  now: Instant;
  onEntry: (entry: Entry) => void;
}

function PriceForm({ trip, now, onEntry }: PriceProps) {
  const { lang, copy } = useLocale();
  const text = copy.own.price;
  const [depart, setDepart] = useState<Day | null>(null);
  const [airline, setAirline] = useState(Object.keys(AIRLINES)[0] ?? OTHER);
  const [name, setName] = useState("");
  const [fare, setFare] = useState("");
  const [bag, setBag] = useState<string | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const day = depart ?? trip.departFrom;
  const known = airline !== OTHER;
  const ready = isReady(trip);

  const submit = () => {
    const at = seen ? fromInput(seen) : Date.now();
    const window = { from: dayMonth(trip.departFrom, lang), to: dayMonth(trip.departTo, lang) };
    const wrong = !ready
      ? text.need
      : day < trip.departFrom || day > trip.departTo
        ? fill(text.window, window)
        : at > Date.now()
          ? text.future
          : localDay(at) > trip.buyBy
            ? text.late
            : "";
    setProblem(wrong);
    if (wrong) return;
    onEntry({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      at,
      depart: day,
      airline: known ? airline : name.trim(),
      fare: Math.round(Number(fare)),
      bag: trip.bags === 0 ? 0 : Math.round(Number(bag ?? suggestedBag(airline))),
    });
    setFare("");
    setSeen(null);
  };

  return (
    <form
      class="own-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <h2>{text.title}</h2>
      {ready && (
        <p class="own-search">
          <a href={searchUrl(trip, day)} target="_blank" rel="noopener noreferrer">
            {text.search}
          </a>
          <span class="note">{text.searchHint}</span>
        </p>
      )}
      <div class="own-fields">
        <Field label={text.depart}>
          <input
            type="date"
            required
            value={formatDay(day)}
            onChange={(event) => {
              const { value } = event.currentTarget;
              if (value && parseDay(value) >= FIRST_DAY) setDepart(parseDay(value));
            }}
          />
        </Field>
        <Field label={text.airline}>
          <select
            value={airline}
            onChange={(event) => {
              setAirline(event.currentTarget.value);
              setBag(null);
            }}
          >
            {Object.entries(AIRLINES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
            <option value={OTHER}>{text.other}</option>
          </select>
        </Field>
        {!known && (
          <Field label={text.otherName}>
            <input
              type="text"
              required
              maxLength={40}
              value={name}
              onInput={(event) => {
                setName(event.currentTarget.value);
              }}
            />
          </Field>
        )}
        <Field
          label={text.fare}
          hint={trip.stayDays === null ? text.fareHintOneWay : text.fareHint}
        >
          <input
            type="number"
            inputMode="decimal"
            required
            min={1}
            max={999999}
            step="any"
            value={fare}
            onInput={(event) => {
              setFare(event.currentTarget.value);
            }}
          />
        </Field>
        {trip.bags > 0 && (
          <Field label={text.bag} hint={known ? text.bagHint : text.bagHintOther}>
            <input
              type="number"
              inputMode="decimal"
              required
              min={0}
              max={9999}
              step="any"
              value={bag ?? String(suggestedBag(airline))}
              onInput={(event) => {
                setBag(event.currentTarget.value);
              }}
            />
          </Field>
        )}
        <Field label={text.seen}>
          <input
            type="datetime-local"
            required
            value={seen ?? toInput(now)}
            onChange={(event) => {
              setSeen(event.currentTarget.value || null);
            }}
          />
        </Field>
      </div>
      <div class="own-submit">
        <button type="submit" class="primary">
          {text.add}
        </button>
        <p role="alert">{problem}</p>
      </div>
      <p class="note">{text.same}</p>
    </form>
  );
}

function Result({ verdict }: { verdict: Verdict }) {
  const { lang, copy } = useLocale();
  const text = copy.own.verdict;
  const { checks, callsAt, toRare, daysLeft } = verdict;
  const check = checks[checks.length - 1];
  if (!check) return null;
  return (
    <div class="own-result" aria-live="polite">
      <DecisionPanel
        check={check}
        number={checks.length}
        total={checks.length}
        words={{
          reading: text.look,
          alert: text.buy,
          silence: text.wait,
          message: text.message,
          noMessage: text.noMessage,
        }}
      />
      <section class="own-next">
        <h3>{text.next}</h3>
        <ul class="plain">
          {daysLeft < 0 ? (
            <li>{text.over}</li>
          ) : (
            <>
              {callsAt !== null && <li>{fill(text.callsAt, { total: money(callsAt, lang) })}</li>}
              <li>{plural(text.rare, toRare)}</li>
              <li>{plural(text.days, daysLeft)}</li>
            </>
          )}
        </ul>
      </section>
    </div>
  );
}

interface HistoryProps {
  state: OwnState;
  verdict: Verdict | null;
  onRemove: (id: string) => void;
}

function History({ state, verdict, onRemove }: HistoryProps) {
  const { lang, copy } = useLocale();
  const text = copy.own.history;
  const { trip } = state;
  const entries = [...state.entries].sort((a, b) => b.at - a.at);
  const outcome = (entry: Entry): string => {
    if (!inWindow(trip, entry)) return text.outside;
    const check = verdict?.checks.find(
      ({ at, reading }) =>
        entry.at >= at &&
        entry.at - at < HOUR &&
        reading.total === totalOf(trip, entry) &&
        reading.depart === entry.depart,
    );
    if (!check) return text.lower;
    return check.facts ? copy.own.verdict.buy : copy.own.verdict.wait;
  };
  return (
    <section class="band own-history" aria-labelledby="own-history">
      <h2 id="own-history">{text.title}</h2>
      {verdict && verdict.checks.length > 1 && <Chart verdict={verdict} label={text.chart} />}
      <div class="scroll" tabIndex={0} role="region" aria-labelledby="own-history">
        <table class="own-table">
          <thead>
            <tr>
              {[text.seen, text.depart, text.airline, text.fare, text.bags, text.total].map(
                (head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ),
              )}
              <th scope="col">{text.decision}</th>
              <th scope="col">
                <span class="visually-hidden">{text.remove}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const total = totalOf(trip, entry);
              return (
                <tr key={entry.id}>
                  <td>{moment(entry.at, lang)}</td>
                  <td>{formatDate(entry.depart, lang)}</td>
                  <td>{airlineName(entry.airline)}</td>
                  <td>{money(entry.fare, lang)}</td>
                  <td>{money(total - entry.fare, lang)}</td>
                  <td>
                    <strong>{money(total, lang)}</strong>
                  </td>
                  <td>{outcome(entry)}</td>
                  <td>
                    <button
                      type="button"
                      aria-label={fill(text.removeLabel, { when: moment(entry.at, lang) })}
                      onClick={() => {
                        onRemove(entry.id);
                      }}
                    >
                      {text.remove}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const HEIGHT = 190;
const PAD = { top: 16, right: 12, bottom: 24, left: 74 };

function Chart({ verdict, label }: { verdict: Verdict; label: string }) {
  const { lang, copy } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const width = useWidth(ref, 900);
  const { checks, limits } = verdict;
  const totals = checks.map(({ reading }) => reading.total ?? 0);
  const low = Math.min(limits.target, ...totals);
  const high = Math.max(limits.ceiling, ...totals);
  const room = Math.max(10, (high - low) * 0.08);
  const first = checks[0]?.at ?? 0;
  const span = Math.max(1, (checks[checks.length - 1]?.at ?? 0) - first);
  const x = (check: Check): number =>
    PAD.left + ((check.at - first) / span) * (width - PAD.left - PAD.right - 8);
  const y = (value: number): number =>
    PAD.top + ((high + room - value) / (high - low + 2 * room)) * (HEIGHT - PAD.top - PAD.bottom);
  const line = checks.map((check, i) => `${x(check)},${y(totals[i] ?? 0)}`).join(" ");
  const last = checks[checks.length - 1];
  return (
    <div class="own-chart" ref={ref}>
      <svg width={width} height={HEIGHT} role="img" aria-label={label}>
        {(["ceiling", "target"] as const).map((name) => (
          <g key={name} class={`own-line own-line-${name}`}>
            <line x1={PAD.left} x2={width - PAD.right} y1={y(limits[name])} y2={y(limits[name])} />
            <text x={0} y={y(limits[name]) - 2}>
              {copy.timeline[name]}
            </text>
            <text x={0} y={y(limits[name]) + 12}>
              {money(limits[name], lang)}
            </text>
          </g>
        ))}
        <polyline class="own-trace" points={line} />
        {checks.map((check, i) => (
          <circle
            key={check.at}
            class={check.facts ? "own-dot own-dot-alert" : "own-dot"}
            cx={x(check)}
            cy={y(totals[i] ?? 0)}
            r={check.facts ? 5.5 : 4}
          >
            <title>{`${moment(check.at, lang)}: ${money(totals[i] ?? 0, lang)}`}</title>
          </circle>
        ))}
        <text x={PAD.left} y={HEIGHT - 6}>
          {dayMonth(localDay(first), lang)}
        </text>
        {last && localDay(last.at) !== localDay(first) && (
          <text x={width - PAD.right} y={HEIGHT - 6} text-anchor="end">
            {dayMonth(localDay(last.at), lang)}
          </text>
        )}
      </svg>
    </div>
  );
}

function download(name: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

interface ToolsProps {
  state: OwnState;
  verdict: Verdict | null;
  onClear: () => void;
}

function Tools({ state, verdict, onClear }: ToolsProps) {
  const { lang, copy } = useLocale();
  const text = copy.own.tools;
  const { trip } = state;
  const [sure, setSure] = useState(false);
  const [origin, destination] = [cityCode(trip.origin), cityCode(trip.destination)];
  const file =
    origin && destination && origin !== destination && verdict
      ? watchFile({ ...trip, origin, destination }, verdict.limits, lang, copy.next.airport)
      : null;
  const remind = () => {
    const now = Date.now();
    const page = `${location.origin}${location.pathname}#minha-viagem`;
    const route = { origin: trip.origin, destination: trip.destination };
    const body = fill(text.remindBody, { search: searchUrl(trip, trip.departFrom), page });
    const title = fill(text.remindTitle, route);
    download("flights.ics", "text/calendar", reminderFile(trip, now, title, body));
  };
  return (
    <section class="band own-tools" aria-labelledby="own-tools">
      <h2 id="own-tools">{text.title}</h2>
      <div class="lead">
        <p>{text.remindText}</p>
        <div class="controls">
          <button
            type="button"
            class="primary"
            disabled={!isReady(trip) || trip.buyBy <= localDay(Date.now())}
            onClick={remind}
          >
            {text.remind}
          </button>
          <button
            type="button"
            disabled={!verdict}
            onClick={() => {
              if (!verdict) return;
              // A marca no início faz o Excel ler os acentos.
              const table = `\uFEFF${tableFile(trip, verdict.checks, text.columns)}`;
              download("flights.csv", "text/csv;charset=utf-8", table);
            }}
          >
            {text.table}
          </button>
          <button
            type="button"
            onBlur={() => {
              setSure(false);
            }}
            onClick={() => {
              if (sure) onClear();
              setSure(!sure);
            }}
          >
            {sure ? text.clearSure : text.clear}
          </button>
        </div>
        <h3>{text.agent}</h3>
        <p>
          {text.agentText} <a href={repositoryFile("docs/operacao.md")}>{copy.next.guide}</a>
        </p>
        {file ? (
          <figure class="file">
            <figcaption>config/vigias.toml</figcaption>
            <pre tabIndex={0}>{file}</pre>
          </figure>
        ) : (
          <p class="note">{text.agentCity}</p>
        )}
      </div>
    </section>
  );
}
