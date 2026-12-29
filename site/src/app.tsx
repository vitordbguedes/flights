import { useEffect, useMemo, useState } from "preact/hooks";
import { Analysis } from "./components/Analysis";
import { Footer } from "./components/Closing";
import { OwnWatch } from "./components/OwnWatch";
import { Product } from "./components/Product";
import { TopBar } from "./components/TopBar";
import type { Day } from "./engine/dates";
import type { Lang } from "./engine/spec";
import { COPY, LocaleContext, describePage, rememberLanguage } from "./i18n";

interface Props {
  today: Day;
  initialLang: Lang;
  initialHash: string;
}

export type Page = "product" | "analysis" | "own";

const pageOf = (hash: string): Page =>
  hash.startsWith("#analise") ? "analysis" : hash === "#minha-viagem" ? "own" : "product";

const ANCHOR: Readonly<Record<Page, string>> = {
  product: "#produto",
  analysis: "#analise",
  own: "#minha-viagem",
};

export function App({ today, initialLang, initialHash }: Props) {
  const [lang, setLang] = useState(initialLang);
  const [hash, setHash] = useState(initialHash);
  const locale = useMemo(() => ({ lang, copy: COPY[lang] }), [lang]);
  const page = pageOf(hash);

  useEffect(() => {
    describePage(lang);
  }, [lang]);

  useEffect(() => {
    const onHash = () => {
      setHash(location.hash);
    };
    addEventListener("hashchange", onHash);
    return () => {
      removeEventListener("hashchange", onHash);
    };
  }, []);

  // As duas páginas dividem o endereço: ao trocar, leva a pessoa ao ponto que o link pediu.
  useEffect(() => {
    const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
    if (target && target.tagName !== "MAIN") target.scrollIntoView();
    else if (hash) scrollTo(0, 0);
  }, [page, hash]);

  return (
    <LocaleContext.Provider value={locale}>
      <a class="skip" href={ANCHOR[page]}>
        {locale.copy.skip}
      </a>
      <TopBar
        page={page}
        onLanguage={(next) => {
          setLang(next);
          rememberLanguage(next);
        }}
      />
      {page === "analysis" && <Analysis />}
      {page === "own" && <OwnWatch today={today} />}
      {page === "product" && <Product today={today} />}
      <Footer />
    </LocaleContext.Provider>
  );
}
