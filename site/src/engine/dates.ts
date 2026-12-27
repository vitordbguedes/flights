/** Datas são dias inteiros desde 1970 e instantes são milissegundos, os dois em UTC. */

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export type Day = number;
export type Instant = number;

export const parseDay = (iso: string): Day => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

export const formatDay = (day: Day): string => new Date(day * DAY).toISOString().slice(0, 10);

export const dayOf = (at: Instant): Day => Math.floor(at / DAY);

/** Segunda-feira é 0, como em Python. 1970-01-01 foi uma quinta. */
export const weekday = (day: Day): number => (((day + 3) % 7) + 7) % 7;

export const parts = (day: Day): { year: number; month: number; day: number } => {
  const date = new Date(day * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};
