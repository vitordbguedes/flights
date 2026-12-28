/** Os números das seções de evidência, lidos dos mesmos arquivos que a documentação cita. */

import backtest from "@data/backtest/resultado.json";
import log from "@data/v1/registro.csv?raw";
import { HOUR, type Instant } from "./engine/dates";

export type PolicyId = keyof typeof backtest.principal.politicas;
export type PolicySummary = (typeof backtest.principal.politicas)["hoje"];

export const POLICIES: readonly PolicyId[] = ["hoje", "versao_1", "todo_dia", "versao_2", "melhor"];

export const BACKTEST = backtest;

export const summaryOf = (id: PolicyId): PolicySummary => backtest.principal.politicas[id];

export interface Run {
  at: Instant;
  trigger: "manual" | "agenda";
  result: "alerta" | "silencio" | "falha";
  cause: "modelo" | "codigo" | "cota" | "";
}

/** Execuções da versão 1 enquanto a vigia estava aberta, sem rota, data nem valor. */
export const RUNS: readonly Run[] = log
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => {
    const [at = "", trigger, result, cause] = line.split(",");
    return { at: Date.parse(at.replace("Z", ":00Z")), trigger, result, cause } as Run;
  });

/** Execuções seguintes, até 27/12/2026, depois que a vigia terminou. */
export const IDLE_RUNS = 69;

export interface Blackout {
  from: Instant;
  to: Instant;
  hours: number;
  cause: Run["cause"];
}

/** Períodos de mais de um dia em que nenhuma execução leu preço. */
export const BLACKOUTS: readonly Blackout[] = (() => {
  const found: Blackout[] = [];
  let lastRead: Instant | null = null;
  let cause: Run["cause"] = "";
  const close = (to: Instant) => {
    if (lastRead === null || !cause) return;
    const hours = (to - lastRead) / HOUR;
    if (hours > 24) found.push({ from: lastRead, to, hours, cause });
  };
  for (const run of RUNS) {
    if (run.result === "falha") {
      if (lastRead !== null) cause ||= run.cause;
      continue;
    }
    close(run.at);
    lastRead = run.at;
    cause = "";
  }
  close(RUNS.at(-1)?.at ?? 0);
  return found;
})();
