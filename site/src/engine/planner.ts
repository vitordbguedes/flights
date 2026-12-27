/** Par de `planner.py`: quando vale gastar uma busca. */

import { HOUR, type Instant } from "./dates";

const MIN_GAP_HOURS = 1;

export interface Budget {
  quota: number;
  reserve: number;
  used: number;
  renewsAt: Instant;
}

export interface Load {
  id: string;
  cost: number;
  lastCheck: Instant | null;
  weight: number;
}

export interface Turn {
  id: string;
  due: boolean;
  reason: "first" | "due" | "wait" | "no_budget";
  gapHours: number | null;
  nextAt: Instant | null;
}

export const budgetLeft = (budget: Budget): number =>
  Math.max(0, budget.quota - budget.reserve - budget.used);

export function gapHours(
  load: Load,
  loads: readonly Load[],
  budget: Budget,
  now: Instant,
): number | null {
  const left = budgetLeft(budget);
  if (left < load.cost) return null;
  const hoursLeft = Math.max((budget.renewsAt - now) / HOUR, 0);
  const totalWeight = loads.reduce((total, item) => total + item.weight, 0);
  return Math.max(MIN_GAP_HOURS, (load.cost * hoursLeft * totalWeight) / (left * load.weight));
}

export function plan(loads: readonly Load[], budget: Budget, now: Instant): Turn[] {
  return loads
    .map((load) => turn(load, loads, budget, now))
    .sort((a, b) => (a.nextAt ?? now) - (b.nextAt ?? now) || (a.id < b.id ? -1 : 1));
}

function turn(load: Load, loads: readonly Load[], budget: Budget, now: Instant): Turn {
  const gap = gapHours(load, loads, budget, now);
  if (gap === null) {
    return {
      id: load.id,
      due: false,
      reason: "no_budget",
      gapHours: null,
      nextAt: budget.renewsAt,
    };
  }
  if (load.lastCheck === null) {
    return { id: load.id, due: true, reason: "first", gapHours: gap, nextAt: now };
  }
  const nextAt = load.lastCheck + gap * HOUR;
  const due = now >= nextAt;
  return { id: load.id, due, reason: due ? "due" : "wait", gapHours: gap, nextAt };
}
