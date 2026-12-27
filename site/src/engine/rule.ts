/** Par de `rule.py`: os cinco portões que decidem se a pessoa é chamada. */

import type { RuleParams } from "./spec";
import type { Decision, Gate, GateId, Kind } from "./types";

export interface LastAlert {
  total: number;
  kind: Kind;
  hoursAgo: number;
  peakSince: number;
}

export interface Situation {
  total: number | null;
  exact: boolean;
  target: number;
  ceiling: number;
  daysLeft: number;
  history: readonly number[];
  lastAlert: LastAlert | null;
  deadlineSent: boolean;
}

export const stoppedBy = (decision: Decision): GateId | null =>
  decision.gates.find((gate) => gate.passed === false)?.id ?? null;

/** Só falta confirmar o preço exato: vale gastar uma busca de detalhe. */
export const needsDetail = (decision: Decision): boolean =>
  stoppedBy(decision) === null && decision.gates.some((gate) => gate.passed === null);

export const dropLimit = (total: number, params: RuleParams): number =>
  Math.floor((total * (100 - params.minDropPct)) / 100);

export function lowMark(history: readonly number[], params: RuleParams): number | null {
  if (history.length < params.lowMinReadings) return null;
  const ordered = [...history].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((params.lowQuantilePct * ordered.length) / 100));
  const typical = ordered[(ordered.length - 1) >> 1] ?? 0;
  return Math.min(ordered[rank - 1] ?? 0, dropLimit(typical, params));
}

const gate = (
  id: GateId,
  passed: boolean | null,
  value: number | null = null,
  limit: number | null = null,
): Gate => ({ id, passed, value, limit });

export function decide(situation: Situation, params: RuleParams): Decision {
  const { total } = situation;
  if (total === null) return { outcome: "blind", kind: null, gates: [gate("reading", false)] };

  const [kind, reference] = reason(situation, total, params);
  const gates = [
    gate("reading", true, total),
    gate("ceiling", total <= situation.ceiling, total, situation.ceiling),
    gate("reason", kind !== null, total, reference),
    novelty(situation, total, kind, params),
    gate("confirmed", situation.exact ? true : null, total),
  ];
  const alert = gates.every((item) => item.passed === true);
  return { outcome: alert ? "alert" : "silence", kind, gates };
}

function reason(
  situation: Situation,
  total: number,
  params: RuleParams,
): readonly [Kind | null, number] {
  if (total <= situation.target) return ["target", situation.target];
  const mark = lowMark(situation.history, params);
  if (mark !== null && total <= mark) return ["low", mark];
  if (situation.daysLeft <= params.lastCallDays && total <= situation.ceiling) {
    return ["deadline", situation.ceiling];
  }
  return [null, Math.max(situation.target, mark ?? 0)];
}

function novelty(situation: Situation, total: number, kind: Kind | null, params: RuleParams): Gate {
  const last = situation.lastAlert;
  if (!last) return gate("novelty", true);
  const limit = dropLimit(last.total, params);
  if (total <= limit) return gate("novelty", true, total, limit);
  if (kind === "target" && last.kind !== "target") {
    return gate("novelty", true, total, situation.target);
  }
  if (kind === "deadline" && !situation.deadlineSent) {
    return gate("novelty", true, total, situation.ceiling);
  }
  const left = last.peakSince * 100 >= last.total * (100 + params.minDropPct);
  if (last.hoursAgo >= params.rearmHours && left && total <= last.total) {
    return gate("novelty", true, total, last.total);
  }
  return gate("novelty", false, total, limit);
}
