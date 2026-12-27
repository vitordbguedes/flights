import { useEffect, useMemo, useState } from "preact/hooks";
import { Analysis } from "./components/Analysis";
import { Footer } from "./components/Closing";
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

const pageOf = (hash: string): "product" | "analysis" =>
  hash.startsWith("#analise") ? "analysis" : "product";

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
      <a class="skip" href={page === "analysis" ? "#analise" : "#produto"}>
        {locale.copy.skip}
      </a>
      <TopBar
        page={page}
        onLanguage={(next) => {
          setLang(next);
          rememberLanguage(next);
        }}
      />
      {page === "analysis" ? <Analysis /> : <Product today={today} />}
      <Footer />
    </LocaleContext.Provider>
  );
}
