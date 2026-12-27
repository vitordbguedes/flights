/** Idioma: `?lang=` vindo do portfólio, depois o que já foi escolhido, depois o do navegador. */

import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { LANGUAGES, MESSAGES, type Lang } from "../engine/spec";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";
import { pt, type Copy } from "./pt";

export type { Copy };

export const COPY: Readonly<Record<Lang, Copy>> = { pt, en, es, it, fr };

/** Chave dividida com o portfólio, que mora na mesma origem. */
const STORAGE_KEY = "vg-lang";

export const LANGUAGE_NAMES: Readonly<Record<Lang, string>> = {
  pt: "Português",
  en: "English",
  es: "Español",
  it: "Italiano",
  fr: "Français",
};

const isLang = (value: string | null | undefined): value is Lang =>
  LANGUAGES.some((lang) => lang === value);

export function detectLanguage(): Lang {
  const asked = new URLSearchParams(location.search).get("lang")?.slice(0, 2).toLowerCase();
  if (isLang(asked)) return asked;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLang(saved)) return saved;
  } catch {
    // Navegação privada pode negar o acesso; seguimos com o idioma do navegador.
  }
  const spoken = navigator.languages.map((tag) => tag.slice(0, 2).toLowerCase()).find(isLang);
  return spoken ?? "pt";
}

export function rememberLanguage(lang: Lang): void {
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // Sem armazenamento, o idioma vale só para esta visita.
  }
  const url = new URL(location.href);
  if (url.searchParams.has("lang")) {
    url.searchParams.set("lang", lang);
    history.replaceState(null, "", url);
  }
}

export function describePage(lang: Lang): void {
  document.documentElement.lang = MESSAGES[lang].locale;
  document.title = COPY[lang].meta.title;
  document
    .querySelector('meta[name="description"]')
    ?.setAttribute("content", COPY[lang].meta.description);
}

const PORTFOLIO = "https://vitordbguedes.github.io/vitor-guedes-portfolio/";

export const portfolioUrl = (lang: Lang): string => (lang === "pt" ? PORTFOLIO : `${PORTFOLIO}${lang}/`);

export interface Locale {
  lang: Lang;
  copy: Copy;
}

export const LocaleContext = createContext<Locale>({ lang: "pt", copy: pt });

export const useLocale = (): Locale => useContext(LocaleContext);
