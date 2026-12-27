/** O que o agente decidiu na leitura mostrada, trava por trava, e o que mandou para a pessoa. */

import type { Check } from "../demo";
import { stoppedBy } from "../engine/rule";
import type { Gate, GateId } from "../engine/types";
import { fill, integer, moment } from "../format";
import { useLocale, type Copy } from "../i18n";
import { compose } from "../engine/template";
import { TelegramMessage } from "./TelegramMessage";

interface Props {
  check: Check;
  number: number;
  total: number;
}

const ORDER: readonly GateId[] = ["reading", "ceiling", "reason", "novelty", "confirmed"];

export function DecisionPanel({ check, number, total }: Props) {
  const { lang, copy } = useLocale();
  const text = copy.decision;
  const { outcome } = check.reading;
  return (
    <section class="decision" aria-labelledby="decision-title" data-outcome={outcome}>
      <header class="decision-head">
        <p>
          {fill(text.reading, { n: number, total })}
          <time dateTime={new Date(check.at).toISOString()}>{moment(check.at, lang)}</time>
        </p>
        <h2 id="decision-title">{text[outcome]}</h2>
        <p class="decision-why">{explain(check, text)}</p>
      </header>
      <table class="gates">
        <thead>
          <tr>
            <th scope="col">{text.gate}</th>
            <th scope="col">{text.value}</th>
            <th scope="col">{text.limit}</th>
            <th scope="col">{text.result}</th>
          </tr>
        </thead>
        <tbody>
          {ORDER.map((id) => (
            <GateRow key={id} id={id} check={check} />
          ))}
        </tbody>
      </table>
      {check.facts ? (
        <TelegramMessage title={text.message} message={compose({ ...check.facts, lang })} />
      ) : (
        <p class="no-message">{outcome === "blind" ? text.blindMessage : text.noMessage}</p>
      )}
    </section>
  );
}

function explain(check: Check, text: Copy["decision"]): string {
  const { outcome, kind } = check.reading;
  if (outcome === "alert" && kind) return text.why[kind];
  const stopped = stoppedBy(check.decision);
  return stopped && stopped !== "confirmed" ? text.why[stopped] : text.why.reason;
}

function GateRow({ id, check }: { id: GateId; check: Check }) {
  const { lang, copy } = useLocale();
  const text = copy.decision;
  const gate = check.decision.gates.find((item) => item.id === id);
  const stopped = stoppedBy(check.decision) === id;
  const [value, limit] = gate ? measures(gate, text, (n) => integer(n, lang)) : ["", ""];
  const result = !gate
    ? ""
    : gate.passed === null
      ? text.pending
      : gate.passed
        ? text.pass
        : stopped
          ? text.stop
          : text.fail;
  return (
    <tr data-result={gate ? (stopped ? "stop" : String(gate.passed)) : "none"}>
      <th scope="row">{text.gates[id]}</th>
      <td>{value}</td>
      <td>{limit}</td>
      <td>{result}</td>
    </tr>
  );
}

function measures(
  gate: Gate,
  text: Copy["decision"],
  show: (value: number) => string,
): [string, string] {
  if (gate.id === "reading") return [gate.passed ? text.read : text.unread, ""];
  if (gate.id === "confirmed") return [gate.passed ? text.exact : "", ""];
  if (gate.id === "novelty" && gate.value === null) return [text.first, ""];
  return [
    gate.value === null ? "" : show(gate.value),
    gate.limit === null ? "" : show(gate.limit),
  ];
}
