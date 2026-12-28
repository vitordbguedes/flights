import { expect, type Page } from "@playwright/test";
import { en } from "../src/i18n/en";
import { es } from "../src/i18n/es";
import { fr } from "../src/i18n/fr";
import { it } from "../src/i18n/it";
import { pt } from "../src/i18n/pt";

export const COPY = { pt, en, es, it, fr };

/** Abre a página e devolve o que deu errado nela até agora. */
export async function open(page: Page, address = "./?lang=pt"): Promise<string[]> {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(address);
  await expect(page.locator("h1").first()).toBeVisible();
  return problems;
}

export const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
