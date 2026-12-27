/** O conferente da frase do modelo, aberto para a pessoa tentar enganar. */

import { useMemo, useState } from "preact/hooks";
import { AIRLINES } from "../engine/spec";
import { sum, type Facts } from "../engine/types";
import { MAX_LENGTH, verify, type Mark } from "../engine/verify";
import { fill, formatDate, money } from "../format";
import { useLocale } from "../i18n";

type Example = "good" | "number" | "promise" | "airline";

const EXAMPLES: readonly Example[] = ["good", "number", "promise", "airline"];

export function Writer({ facts: given }: { facts: Facts }) {
  const { lang, copy } = useLocale();
  const text = copy.writer;
  const facts = useMemo(() => ({ ...given, lang }), [given, lang]);
  const [example, setExample] = useState<Example | null>("number");
  const [typed, setTyped] = useState("");

  const total = sum(facts.cost);
  const sentences: Record<Example, string> = {
    good: fill(text.sentences.good, {
      gap: money(Math.abs(facts.target - total), lang),
      days: facts.daysLeft,
    }),
    number: fill(text.sentences.number, { wrong: money(Math.round(total * 0.83), lang) }),
    promise: text.sentences.promise,
    airline: fill(text.sentences.airline, {
      airline: Object.values(AIRLINES).find((name) => name !== facts.airline) ?? "",
    }),
  };
  const sentence = example ? sentences[example] : typed;
  const verdict = verify(sentence, facts);
  const wrong = verdict.marks.filter((mark) => !mark.ok);

  const rows: [string, string][] = [
    [text.factLabels.total, money(total, lang)],
    [text.factLabels.target, money(facts.target, lang)],
    [text.factLabels.gap, money(Math.abs(facts.target - total), lang)],
    [text.factLabels.route, `${facts.origin}, ${facts.destination}`],
    [
      text.factLabels.dates,
      [facts.depart, facts.comeback]
        .filter((day) => day !== null)
        .map((day) => formatDate(day, lang))
        .join("; "),
    ],
    [text.factLabels.airline, facts.airline],
    [text.factLabels.daysLeft, String(facts.daysLeft)],
    [text.factLabels.readings, String(facts.readings)],
  ];

  return (
    <section class="band writer" aria-labelledby="writer-title">
      <h2 id="writer-title">{text.title}</h2>
      <p class="lead">{text.text}</p>
      <div class="checker">
        <div class="facts">
          <h3>{text.facts}</h3>
          <dl>
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div class="trial">
          <h3>{text.try}</h3>
          <div class="examples">
            {EXAMPLES.map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={example === id}
                onClick={() => {
                  setExample(id);
                }}
              >
                {text.examples[id]}
              </button>
            ))}
          </div>
          <label>
            <span class="visually-hidden">{text.label}</span>
            <textarea
              rows={3}
              maxLength={MAX_LENGTH + 60}
              value={sentence}
              onInput={(event) => {
                setTyped(event.currentTarget.value);
                setExample(null);
              }}
            />
          </label>
          <div class="verdict" data-ok={verdict.ok} role="status">
            <p class="verdict-text">{highlight(sentence, verdict.marks)}</p>
            <p class="verdict-result">{verdict.ok ? text.ok : text.bad}</p>
            {wrong.length > 0 ? (
              <ul>
                {wrong.map((mark) => (
                  <li key={`${mark.start}-${mark.kind}`}>
                    {mark.kind === "length" ? null : (
                      <strong>{sentence.slice(mark.start, mark.end)}</strong>
                    )}{" "}
                    {text.kinds[mark.kind]}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p class="note">{text.note}</p>
        </div>
      </div>
    </section>
  );
}

function highlight(sentence: string, marks: readonly Mark[]) {
  const pieces = [];
  let cursor = 0;
  for (const mark of marks) {
    if (mark.start < cursor || mark.kind === "length") continue;
    pieces.push(sentence.slice(cursor, mark.start));
    pieces.push(
      <mark key={mark.start} data-ok={mark.ok}>
        {sentence.slice(mark.start, mark.end)}
      </mark>,
    );
    cursor = mark.end;
  }
  pieces.push(sentence.slice(cursor));
  return pieces;
}
