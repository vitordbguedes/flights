/** Monta o HTML em português no build, para busca, prévia de link e quem está sem JavaScript. */

import { renderToString } from "preact-render-to-string";
import { App } from "./app";
import { localDay } from "./format";
import { pt } from "./i18n/pt";

export const meta = pt.meta;

export const html = (now: number): string =>
  renderToString(<App today={localDay(now)} initialLang="pt" initialHash="" />);
