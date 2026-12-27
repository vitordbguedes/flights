/** As mesmas constantes que o agente em Python lê. Nenhuma regra de negócio mora no site. */

import cadence from "@spec/cadence.json";
import fees from "@spec/fees.json";
import market from "@spec/market.json";
import en from "@spec/messages/en.json";
import es from "@spec/messages/es.json";
import fr from "@spec/messages/fr.json";
import it from "@spec/messages/it.json";
import pt from "@spec/messages/pt.json";
import rule from "@spec/rule.json";
import table from "@data/rotas/rotas.json";

export const LANGUAGES = ["pt", "en", "es", "it", "fr"] as const;
export type Lang = (typeof LANGUAGES)[number];

export interface RuleParams {
  minDropPct: number;
  lowQuantilePct: number;
  lowMinReadings: number;
  lastCallDays: number;
  rearmHours: number;
  maxDetailsPerCheck: number;
}

export const RULE: RuleParams = {
  minDropPct: rule.min_drop_pct,
  lowQuantilePct: rule.low_quantile_pct,
  lowMinReadings: rule.low_min_readings,
  lastCallDays: rule.last_call_days,
  rearmHours: rule.rearm_hours,
  maxDetailsPerCheck: rule.max_details_per_check,
};

export const MARKET = market;

export const INTERVALS: readonly number[] = cadence.intervalos_horas;

export const BAG_FEES: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(fees.bag).map(([code, item]) => [code, item.valor]),
);

export const AIRLINES: Readonly<Record<string, string>> = fees.airlines;

export const FEES_CHECKED_ON = fees.conferido_em;

export type Messages = typeof pt;

export const MESSAGES: Readonly<Record<Lang, Messages>> = { pt, en, es, it, fr };

export interface Route {
  km: number;
  tarifa: number;
  assentos: number;
  cias: Readonly<Record<string, readonly [number, number]>>;
}

export const ROUTES = table.rotas as unknown as Readonly<Record<string, Route>>;

export const CITIES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(table.cidades).map(([code, item]) => [code, String(item[0])]),
);

export const ROUTES_PERIOD = table.periodo as [string, string];

export const routeKey = (origin: string, destination: string): string =>
  [origin, destination].sort().join("-");

export const hasRoute = (origin: string, destination: string): boolean =>
  routeKey(origin, destination) in ROUTES;

export const cityName = (code: string): string => CITIES[code] ?? code;
