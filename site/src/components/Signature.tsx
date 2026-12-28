/** Selo "Vitor✦" do autor: assinatura curta junto ao título e faixa de copyright no fim da página. */

import { useLocale } from "../i18n";
import { AUTHOR, SIGNATURE } from "../i18n/signature";

export function SigMark({ full = false }: { full?: boolean }) {
  return (
    <span class="sig-mark">
      <i>V</i>itor{full && " Guedes"}
      <sup aria-hidden="true">✦</sup>
    </span>
  );
}

export function ByLine() {
  const { lang } = useLocale();
  return (
    <a class="byline" href={AUTHOR.portfolio} target="_blank" rel="noopener">
      {SIGNATURE[lang].by} <SigMark />
    </a>
  );
}

export function CopyrightBand() {
  const { lang } = useLocale();
  const signature = SIGNATURE[lang];
  return (
    <div class="copyright-band">
      <a class="copyright-seal" href={AUTHOR.portfolio} target="_blank" rel="noopener">
        <SigMark full />
      </a>
      <p class="copyright-line">{signature.copyright}</p>
      <nav class="copyright-links" aria-label={signature.links}>
        <a href={AUTHOR.portfolio} target="_blank" rel="noopener">
          {signature.portfolio} <span aria-hidden="true">↗</span>
        </a>
        <a href={AUTHOR.linkedin} target="_blank" rel="noopener">
          LinkedIn <span aria-hidden="true">↗</span>
        </a>
      </nav>
    </div>
  );
}
