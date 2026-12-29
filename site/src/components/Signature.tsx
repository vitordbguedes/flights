/** Selo do autor: assinatura e copyright no fim de toda página. */

import { portfolioUrl, useLocale } from "../i18n";
import { AUTHOR, SIGNATURE } from "../i18n/signature";

function Mark({ size }: { size: number }) {
  return (
    <svg class="mark" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <path d="M25.89 8.50A48 48 0 0 1 74.11 8.50L50.00 63.18ZM81.11 13.45A48 48 0 0 1 95.91 36.00H71.17ZM18.89 13.45L50.00 84.00A34 34 0 0 0 82.65 59.50H60.80L66.76 46.00H97.83A48 48 0 1 1 18.89 13.45Z" />
    </svg>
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
