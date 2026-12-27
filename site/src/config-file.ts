/** A viagem da tela no formato que o agente lê. */

import type { Limits, Trip } from "./demo";
import { formatDay } from "./engine/dates";
import { cityName, type Lang } from "./engine/spec";

/** Cidades com mais de um aeroporto usam código metropolitano na ANAC, que a busca não aceita. */
const MAIN_AIRPORT: Readonly<Record<string, string>> = { SAO: "GRU", RIO: "GIG", BHZ: "CNF" };

const slug = (code: string): string =>
  cityName(code)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

export function watchFile(trip: Trip, limits: Limits, lang: Lang, note: string): string {
  const airport = (code: string): string => {
    const main = MAIN_AIRPORT[code];
    return main ? `"${main}"  # ${note}` : `"${code}"`;
  };
  return [
    "[[watch]]",
    `id = "${`${slug(trip.origin)}-${slug(trip.destination)}`.slice(0, 40)}"`,
    `origin = ${airport(trip.origin)}`,
    `destination = ${airport(trip.destination)}`,
    `origin_name = "${cityName(trip.origin)}"`,
    `destination_name = "${cityName(trip.destination)}"`,
    `depart_from = ${formatDay(trip.departFrom)}`,
    `depart_to = ${formatDay(trip.departTo)}`,
    ...(trip.stayDays === null ? [] : [`stay_days = ${trip.stayDays}`]),
    `buy_by = ${formatDay(trip.buyBy)}`,
    `target = ${limits.target}`,
    `ceiling = ${limits.ceiling}`,
    `bags = ${trip.bags}`,
    `lang = "${lang}"`,
    "",
  ].join("\n");
}
