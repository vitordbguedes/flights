/** Selo do autor: assinatura e copyright no fim de toda página. */

import { portfolioUrl, useLocale } from "../i18n";
import { AUTHOR, SIGNATURE } from "../i18n/signature";

function Mark({ size }: { size: number }) {
  return (
    <svg class="mark" viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      <path d="M23.07 10.26L50 86L66 48H97.96A48 48 0 1 1 23.07 10.26ZM38.52 3.39A48 48 0 0 1 66.32 4.86L51 50Z" />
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
