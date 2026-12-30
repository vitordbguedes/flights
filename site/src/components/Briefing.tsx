/** A faixa de dados da viagem, como o cabeçalho de uma carta de aproximação. */

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { MAX_WINDOW_DAYS, type Limits, type Trip } from "../demo";
import { formatDay, parseDay, type Day } from "../engine/dates";
import { MESSAGES, ROUTES, cityName, hasRoute } from "../engine/spec";
import { dayMonth, plural } from "../format";
import { useLocale } from "../i18n";

interface Props {
  trip: Trip;
  limits: Limits;
  today: Day;
  onTrip: (trip: Trip) => void;
  onLimits: (limits: Limits) => void;
}

const WIDE = "(min-width: 721px)";

/** No celular a faixa começa fechada, para o calendário caber na primeira tela. */
const startsOpen = (): boolean => typeof matchMedia === "undefined" || matchMedia(WIDE).matches;

const STAYS = [2, 3, 4, 5, 7, 10, 14, 21];

const cities = [...new Set(Object.keys(ROUTES).flatMap((key) => key.split("-")))].sort((a, b) =>
  cityName(a).localeCompare(cityName(b), "pt"),
);

function Field({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <label class="field">
      <span class="field-label">{label}</span>
      {children}
    </label>
  );
}

export function Briefing({ trip, limits, today, onTrip, onLimits }: Props) {
  const { lang, copy } = useLocale();
  const { brief } = copy;
  const [open, setOpen] = useState(startsOpen);
  // Ao girar o aparelho a faixa larga não tem botão para abrir: ela precisa abrir sozinha.
  useEffect(() => {
    const wide = matchMedia(WIDE);
    const onTurn = () => {
      setOpen(wide.matches);
    };
    wide.addEventListener("change", onTurn);
    return () => {
      wide.removeEventListener("change", onTurn);
    };
  }, []);
  const reachable = useMemo(
    () => cities.filter((code) => hasRoute(trip.origin, code)),
    [trip.origin],
  );

  const setOrigin = (origin: string) => {
    const destination = hasRoute(origin, trip.destination)
      ? trip.destination
      : (cities.find((code) => hasRoute(origin, code)) ?? trip.destination);
    onTrip({ ...trip, origin, destination });
  };
  const setFrom = (value: string) => {
    if (!value) return;
    const length = trip.departTo - trip.departFrom;
    const departFrom = Math.max(parseDay(value), trip.buyBy + 1);
    onTrip({ ...trip, departFrom, departTo: departFrom + length });
  };
  const setTo = (value: string) => {
    if (!value) return;
    const last = trip.departFrom + MAX_WINDOW_DAYS - 1;
    onTrip({ ...trip, departTo: Math.min(last, Math.max(trip.departFrom, parseDay(value))) });
  };
  const setBuyBy = (value: string) => {
    if (!value) return;
    const buyBy = Math.min(trip.departFrom - 1, Math.max(today + 1, parseDay(value)));
    onTrip({ ...trip, buyBy });
  };
  const amount = (event: { currentTarget: HTMLInputElement }): number | null => {
    const value = Math.round(event.currentTarget.valueAsNumber);
    return Number.isFinite(value) && value > 0 ? value : null;
  };

  return (
    <details
      class="brief"
      open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary class="brief-summary">
        <strong>
          {cityName(trip.origin)}, {cityName(trip.destination)}
        </strong>
        <span>
          {dayMonth(trip.departFrom, lang)} {brief.to} {dayMonth(trip.departTo, lang)}
        </span>
        <span class="brief-change">{brief.summary}</span>
      </summary>
      <form
        class="brief-fields"
        aria-label={brief.label}
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Field label={brief.origin}>
          <select
            value={trip.origin}
            onChange={(event) => {
              setOrigin(event.currentTarget.value);
            }}
          >
            {cities.map((code) => (
              <option key={code} value={code}>
                {cityName(code)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={brief.destination}>
          <select
            value={trip.destination}
            onChange={(event) => {
              onTrip({ ...trip, destination: event.currentTarget.value });
            }}
          >
            {reachable.map((code) => (
              <option key={code} value={code}>
                {cityName(code)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={brief.from}>
          <input
            type="date"
            value={formatDay(trip.departFrom)}
            min={formatDay(trip.buyBy + 1)}
            onChange={(event) => {
              setFrom(event.currentTarget.value);
            }}
          />
        </Field>
        <Field label={brief.to}>
          <input
            type="date"
            value={formatDay(trip.departTo)}
            min={formatDay(trip.departFrom)}
            max={formatDay(trip.departFrom + MAX_WINDOW_DAYS - 1)}
            onChange={(event) => {
              setTo(event.currentTarget.value);
            }}
          />
        </Field>
        <Field label={brief.stay}>
          <select
            value={trip.stayDays ?? 0}
            onChange={(event) => {
              onTrip({ ...trip, stayDays: Number(event.currentTarget.value) || null });
            }}
          >
            <option value={0}>{brief.oneWay}</option>
            {STAYS.map((days) => (
              <option key={days} value={days}>
                {plural(brief.days, days)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={brief.bags}>
          <select
            value={trip.bags}
            onChange={(event) => {
              onTrip({ ...trip, bags: Number(event.currentTarget.value) });
            }}
          >
            {[0, 1, 2].map((bags) => (
              <option key={bags} value={bags}>
                {plural(brief.bagCount, bags)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={brief.buyBy}>
          <input
            type="date"
            value={formatDay(trip.buyBy)}
            min={formatDay(today + 1)}
            max={formatDay(trip.departFrom - 1)}
            onChange={(event) => {
              setBuyBy(event.currentTarget.value);
            }}
          />
        </Field>
        <Field label={`${brief.target} (${MESSAGES.pt.money.prefix.trim()})`}>
          <input
            type="number"
            inputMode="numeric"
            step={10}
            min={10}
            max={limits.ceiling}
            value={limits.target}
            onChange={(event) => {
              const target = amount(event);
              if (target) onLimits({ ...limits, target: Math.min(target, limits.ceiling) });
            }}
          />
        </Field>
        <Field label={`${brief.ceiling} (${MESSAGES.pt.money.prefix.trim()})`}>
          <input
            type="number"
            inputMode="numeric"
            step={10}
            min={limits.target}
            value={limits.ceiling}
            onChange={(event) => {
              const ceiling = amount(event);
              if (ceiling) onLimits({ ...limits, ceiling: Math.max(ceiling, limits.target) });
            }}
          />
        </Field>
      </form>
    </details>
  );
}
