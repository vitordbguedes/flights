/** Limites, próximo passo, ficha do projeto e rodapé. */

import { useState } from "preact/hooks";
import { watchFile } from "../config-file";
import type { Limits, Trip } from "../demo";
import { parseDay } from "../engine/dates";
import { FEES_CHECKED_ON } from "../engine/spec";
import { summaryOf } from "../evidence";
import { dayMonth, fill, integer } from "../format";
import { useLocale } from "../i18n";
import { AUTHOR } from "../i18n/signature";
import { REPOSITORY, STACK, TESTS, repositoryFile } from "../project";
import { Authorship } from "./Signature";

export function LimitsSection() {
  const { lang, copy } = useLocale();
  const { limits } = copy;
  const fees = `${dayMonth(parseDay(FEES_CHECKED_ON), lang)} ${FEES_CHECKED_ON.slice(0, 4)}`;
  return (
    <section class="band limits" aria-labelledby="limits-title">
      <h2 id="limits-title">{limits.title}</h2>
      <ul class="plain">
        {limits.items.map((item) => (
          <li key={item}>{fill(item, { fees })}</li>
        ))}
      </ul>
    </section>
  );
}

export function NextStep({ trip, limits }: { trip: Trip; limits: Limits }) {
  const { lang, copy } = useLocale();
  const { next } = copy;
  const [copied, setCopied] = useState(false);
  const file = watchFile(trip, limits, lang, next.airport);
  const [beforeLink, afterLink] = next.license.split("{link}");
  const less = integer(summaryOf("versao_2").pagou_menos, lang);
  return (
    <section class="band next" aria-labelledby="next-title">
      <h2 id="next-title">{next.title}</h2>
      <p class="lead">
        {next.text} {fill(next.rule, { less })}
      </p>
      <div class="handoff">
        <div>
          <h3>{next.run}</h3>
          <p>{next.runText}</p>
          <ol>
            {next.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p>
            <a href={repositoryFile("docs/operacao.md")}>{next.guide}</a>
          </p>
          <p class="note">
            {beforeLink}
            <a href={AUTHOR.linkedin}>LinkedIn</a>
            {afterLink}
          </p>
        </div>
        <figure class="file">
          <figcaption>
            config/vigias.toml
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(file).then(() => {
                  setCopied(true);
                  setTimeout(() => {
                    setCopied(false);
                  }, 1600);
                });
              }}
            >
              {copied ? next.copied : next.copy}
            </button>
          </figcaption>
          <pre tabIndex={0}>{file}</pre>
        </figure>
      </div>
    </section>
  );
}

export function ProjectSheet() {
  const { copy } = useLocale();
  const { sheet } = copy;
  return (
    <section class="band sheet" aria-labelledby="sheet-title">
      <h2 id="sheet-title">{sheet.title}</h2>
      <dl>
        <Row label={sheet.rows.state} value={sheet.state} />
        <Row label={sheet.rows.period} value={sheet.period} />
        <Row label={sheet.rows.role} value={sheet.role} />
        <Row label={sheet.rows.stack} value={STACK.join(", ")} />
        <Row label={sheet.rows.data} value={sheet.data} />
        <Row label={sheet.rows.tests} value={fill(sheet.tests, TESTS)} />
        <div>
          <dt>{sheet.rows.code}</dt>
          <dd>
            <a href={REPOSITORY}>{REPOSITORY.replace("https://", "")}</a>
          </dd>
        </div>
        <div>
          <dt>{sheet.rows.others}</dt>
          <dd>
            <a href="./licencas.txt">{sheet.others}</a>
          </dd>
        </div>
      </dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export function Footer() {
  const { copy } = useLocale();
  return (
    <footer class="foot">
      <Authorship note={copy.footer} />
    </footer>
  );
}
