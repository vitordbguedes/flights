import type { Day, Instant } from "./dates";
import type { Lang } from "./spec";

export type Kind = "target" | "low" | "deadline";
export type Outcome = "alert" | "silence" | "blind";
export type GateId = "reading" | "ceiling" | "reason" | "novelty" | "confirmed";
export type Cause = "quota" | "network" | "format" | "empty" | "auth";

export interface Watch {
  origin: string;
  destination: string;
  departFrom: Day;
  departTo: Day;
  /** Dias entre ida e volta; null é só ida. */
  stayDays: number | null;
  buyBy: Day;
  target: number;
  ceiling: number;
  bags: number;
  seatFee: number;
  pointsCredit: Readonly<Record<string, number>>;
  airlines: readonly string[];
  weekdays: readonly number[];
  lang: Lang;
}

export interface Quote {
  depart: Day;
  comeback: Day | null;
  fare: number;
}

export interface Offer extends Quote {
  airline: string;
}

export interface Cost {
  fare: number;
  bags: number;
  seat: number;
  credit: number;
}

export interface Gate {
  id: GateId;
  /** null: ainda depende da busca de detalhe. */
  passed: boolean | null;
  value: number | null;
  limit: number | null;
}

export interface Decision {
  outcome: Outcome;
  kind: Kind | null;
  gates: readonly Gate[];
}

export interface Reading {
  at: Instant;
  outcome: Outcome;
  bound: number | null;
  total: number | null;
  fare: number | null;
  depart: Day | null;
  comeback: Day | null;
  airline: string | null;
  kind: Kind | null;
  stoppedBy: GateId | null;
  cause: Cause | null;
  searches: number;
}

export interface Alert {
  at: Instant;
  kind: Kind;
  total: number;
  depart: Day;
  comeback: Day | null;
  airline: string;
}

export interface Facts {
  kind: Kind;
  lang: Lang;
  origin: string;
  destination: string;
  depart: Day;
  comeback: Day | null;
  airline: string;
  cost: Cost;
  target: number;
  ceiling: number;
  daysLeft: number;
  readings: number;
  lastAlert: number | null;
  returned: boolean;
}

export const legs = (watch: Watch): number => (watch.stayDays === null ? 1 : 2);

export const sum = (cost: Cost): number => cost.fare + cost.bags + cost.seat - cost.credit;
