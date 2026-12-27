import "@fontsource/b612/latin-400.css";
import "@fontsource/b612/latin-700.css";
import "@fontsource/b612-mono/latin-400.css";
import { render } from "preact";
import { App } from "./app";
import { localDay } from "./format";
import { detectLanguage } from "./i18n";
import "./styles.css";

const root = document.getElementById("app");
if (root) {
  // A página pré-montada serve a quem chega sem JavaScript; aqui ela é refeita com a data de hoje.
  root.replaceChildren();
  render(
    <App today={localDay(Date.now())} initialLang={detectLanguage()} initialHash={location.hash} />,
    root,
  );
}
