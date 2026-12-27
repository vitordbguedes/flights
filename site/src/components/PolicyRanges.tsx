/** Quanto cada política pagou, em relação a comprar no primeiro dia. */

import { POLICIES, summaryOf } from "../evidence";
import { decimal, integer } from "../format";
import { useLocale } from "../i18n";

const LOW = 60;
const HIGH = 140;
const at = (value: number): string =>
  `${(100 * (Math.min(HIGH, Math.max(LOW, value)) - LOW)) / (HIGH - LOW)}%`;
const span = (from: number, to: number) => ({
  left: at(from),
  right: `calc(100% - ${at(to)})`,
});

export function PolicyRanges() {
  const { lang, copy } = useLocale();
  const text = copy.evidence.backtest;
  return (
    <figure class="ranges">
      <figcaption>
        <strong>{text.simulated}</strong> {text.legend}
      </figcaption>
      <table>
        <thead>
          <tr>
            <td />
            <td class="ranges-axis" aria-hidden="true">
              {[80, 100, 120].map((mark) => (
                <span key={mark} style={{ left: at(mark) }}>
                  {mark}
                </span>
              ))}
            </td>
            <th scope="col">{text.mean}</th>
            <th scope="col">{text.less}</th>
            <th scope="col">{text.more}</th>
            <th scope="col">{text.searches}</th>
          </tr>
        </thead>
        <tbody>
          {POLICIES.map((id) => {
            const row = summaryOf(id);
            return (
              <tr key={id} data-policy={id}>
                <th scope="row">
                  {text.policies[id]}
                  {id === "melhor" ? <small>{text.hindsight}</small> : null}
                </th>
                <td class="ranges-plot" aria-hidden="true">
                  <span class="ranges-zero" style={{ left: at(100) }} />
                  <span class="ranges-wide" style={span(row.p10, row.p90)} />
                  <span class="ranges-half" style={span(row.p25, row.p75)} />
                  <span class="ranges-mean" style={{ left: at(row.media) }} />
                </td>
                <td data-label={text.mean}>{decimal(row.media, lang)}</td>
                <td data-label={text.less}>
                  {id === "hoje" ? "" : `${integer(row.pagou_menos, lang)}%`}
                </td>
                <td data-label={text.more}>
                  {id === "hoje" ? "" : `${integer(row.pagou_mais, lang)}%`}
                </td>
                <td data-label={text.searches}>
                  {row.buscas > 0 ? integer(row.buscas, lang) : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </figure>
  );
}
