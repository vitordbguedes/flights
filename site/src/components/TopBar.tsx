import { LANGUAGES, type Lang } from "../engine/spec";
import { LANGUAGE_NAMES, portfolioUrl, useLocale } from "../i18n";
import { REPOSITORY } from "../project";

interface Props {
  page: "product" | "analysis";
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
            <a href="#decisao">{nav.decision}</a>
            <a href="#evidencia">{nav.evidence}</a>
            <a href="#analise">{nav.analysis}</a>
          </>
        ) : (
          <a href="#produto">{nav.home}</a>
        )}
      </nav>
      <label class="topbar-lang">
        <span class="visually-hidden">{nav.language}</span>
        <select
          value={lang}
          onChange={(event) => {
            onLanguage(event.currentTarget.value as Lang);
          }}
        >
          {LANGUAGES.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_NAMES[code]}
            </option>
          ))}
        </select>
      </label>
      <a class="topbar-code" href={REPOSITORY}>
        {nav.code}
      </a>
    </header>
  );
}
