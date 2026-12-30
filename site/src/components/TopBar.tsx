import { LANGUAGES, type Lang } from "../engine/spec";
import { LANGUAGE_NAMES, portfolioUrl, useLocale } from "../i18n";
import type { Page } from "../app";
import { REPOSITORY } from "../project";

interface Props {
  page: Page;
  onLanguage: (lang: Lang) => void;
}

export function TopBar({ page, onLanguage }: Props) {
  const { lang, copy } = useLocale();
  const { nav } = copy;
  return (
    <header class="topbar">
      <a class="topbar-home" href={portfolioUrl(lang)} title={nav.backHint}>
        {nav.back}
      </a>
      <a class="topbar-name" href="#produto">
        FlightS
      </a>
      <nav class="topbar-nav" aria-label="FlightS">
        {page === "product" ? (
          <>
            <a href="#minha-viagem">{copy.own.nav}</a>
            <a href="#decisao">{nav.decision}</a>
            <a href="#evidencia">{nav.evidence}</a>
            <a href="#analise">{nav.analysis}</a>
          </>
        ) : (
          <a href="#produto">{nav.home}</a>
        )}
        <a class="topbar-nav-code" href={REPOSITORY}>
          {nav.code}
        </a>
      </nav>
      <nav class="topbar-lang" aria-label={nav.language}>
        {LANGUAGES.map((code) => (
          <button
            key={code}
            type="button"
            lang={code}
            title={LANGUAGE_NAMES[code]}
            aria-current={code === lang ? "true" : undefined}
            onClick={() => {
              if (code !== lang) onLanguage(code);
            }}
          >
            {code.toUpperCase()}
          </button>
        ))}
      </nav>
      <a class="topbar-code" href={REPOSITORY}>
        {nav.code}
      </a>
    </header>
  );
}
