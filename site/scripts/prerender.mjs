import { readFileSync, writeFileSync } from "node:fs";
import { html, meta } from "../.ssr/server.js";

const page = new URL("../dist/index.html", import.meta.url);
const escape = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
const filled = readFileSync(page, "utf8")
  .replaceAll("%TITLE%", escape(meta.title))
  .replaceAll("%DESCRIPTION%", escape(meta.description))
  .replace("<!--app-->", html(Date.now()));

if (filled.includes("<!--app-->") || filled.includes("%TITLE%")) {
  throw new Error("index.html saiu do build sem o conteúdo pré-montado");
}
writeFileSync(page, filled);
console.log(`index.html: ${Math.round(filled.length / 1024)} KB`);
