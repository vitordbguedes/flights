/** Números, datas e trechos de texto no idioma de quem lê. */

import { HOUR, dayOf, parts, type Instant } from "./engine/dates";
import { MESSAGES, type Lang } from "./engine/spec";
import { fill, formatDate, money } from "./engine/template";

export { fill, formatDate, money };

const BRASILIA = -3 * HOUR;

export function decimal(value: number, lang: Lang, digits = 1): string {
  return new Intl.NumberFormat(MESSAGES[lang].locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Diferença com sinal, com o sinal de menos tipográfico. */
export const signed = (value: number, lang: Lang, digits = 1): string =>
  `${value > 0 ? "+" : value < 0 ? "\u2212" : ""}${decimal(Math.abs(value), lang, digits)}`;

export const integer = (value: number, lang: Lang): string => decimal(value, lang, 0);

export function clock(at: Instant): string {
  const minutes = Math.floor((((at + BRASILIA) % 86_400_000) + 86_400_000) / 60_000) % 1440;
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

export const localDay = (at: Instant): number => dayOf(at + BRASILIA);

export const moment = (at: Instant, lang: Lang): string =>
  `${formatDate(localDay(at), lang)}, ${clock(at)}`;

export function dayMonth(day: number, lang: Lang): string {
  const date = parts(day);
  return `${date.day} ${MESSAGES[lang].months[date.month - 1] ?? ""}`;
}

export interface Plural {
  zero?: string;
  one: string;
  other: string;
}

export function plural(forms: Plural, n: number): string {
  const form = n === 0 && forms.zero ? forms.zero : n === 1 ? forms.one : forms.other;
  return fill(form, { n });
}
