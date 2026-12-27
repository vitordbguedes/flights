import { TESTS } from "../project";
import { BACKTEST, RUNS, summaryOf } from "../evidence";
import { decimal, fill, integer } from "../format";
import { useLocale } from "../i18n";
import { PolicyRanges } from "./PolicyRanges";
import { RunLog } from "./RunLog";

export function Evidence() {
  const { lang, copy } = useLocale();
  const text = copy.evidence;
  const read = RUNS.filter((run) => run.result !== "falha").length;
  const alerts = RUNS.filter((run) => run.result === "alerta").length;
  const cheaper = (value: number) => decimal(100 - value, lang);
  const trips = integer(BACKTEST.principal.viagens, lang);

  return (
    <section class="band evidence" id="evidencia" aria-labelledby="evidence-title">
      <h2 id="evidence-title">{text.title}</h2>

      <article>
        <h3>{text.v1.title}</h3>
        <p class="lead">{fill(text.v1.text, { complete: read, alerts })}</p>
        <RunLog />
        <table class="lessons">
          <thead>
            <tr>
              <th scope="col">{text.v1.before}</th>
              <th scope="col">{text.v1.after}</th>
            </tr>
          </thead>
          <tbody>
            {text.v1.rows.map(([before, after]) => (
              <tr key={before}>
                <td>{before}</td>
                <td>{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>

      <article>
        <h3>{fill(text.backtest.title, { n: trips })}</h3>
        <p class="lead">{text.backtest.text}</p>
        <PolicyRanges />
        <p class="reading">
          {fill(text.backtest.reading, {
            v2: cheaper(summaryOf("versao_2").media),
            daily: cheaper(summaryOf("todo_dia").media),
          })}{" "}
          <a href="#analise">{text.backtest.more_link}</a>
        </p>
      </article>

      <article>
        <h3>{text.tests.title}</h3>
        <p class="lead">{fill(text.tests.text, TESTS)}</p>
      </article>
    </section>
  );
}
