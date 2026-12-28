/** Selo do autor: símbolo junto ao título, assinatura e copyright no fim de toda página. */

import { portfolioUrl, useLocale } from "../i18n";
import { AUTHOR, SIGNATURE } from "../i18n/signature";

function Mark({ size }: { size: number }) {
  return (
    <svg class="mark" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <path d="M25.91 8.48A48 48 0 0 1 74.09 8.48L50.00 67.83ZM18.87 13.47L50.00 90.17L62.98 58.20L97.29 58.20A48 48 0 1 1 18.87 13.47ZM81.13 13.47A48 48 0 0 1 98.00 49.80L66.38 49.80Z" />
    </svg>
  );
}

export function ByLine() {
  const { lang } = useLocale();
  return (
    <a class="byline" href={portfolioUrl(lang)}>
      <Mark size={18} />
      <span>{SIGNATURE[lang].project}</span>
    </a>
  );
}

export function Authorship({ note }: { note: string }) {
  const { lang } = useLocale();
  const signature = SIGNATURE[lang];
  return (
    <div class="authorship">
      <div>
        <a class="authorship-name" href={portfolioUrl(lang)}>
          <Mark size={24} />
          <span>{AUTHOR.name}</span>
        </a>
        <p>{signature.copyright}</p>
        <p class="note">{note}</p>
        <nav aria-label={signature.links}>
          <a href={portfolioUrl(lang)}>{signature.portfolio}</a>
          <a href={AUTHOR.linkedin}>LinkedIn</a>
        </nav>
      </div>
      <img src="./selo.svg" width="112" height="112" alt="" loading="lazy" />
    </div>
  );
}
