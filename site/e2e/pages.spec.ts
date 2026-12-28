import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { SIGNATURE } from "../src/i18n/signature";
import { COPY, open, overflow } from "./open";

for (const [lang, copy] of Object.entries(COPY)) {
  test(`${lang}: produto e análise abrem sem erro e cabem na tela`, async ({ page }) => {
    const problems = await open(page, `./?lang=${lang}`);
    await expect(page.locator("h1")).toHaveText(copy.hero.title);
    await expect(page).toHaveTitle(copy.meta.title);
    await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);

    await page.setViewportSize({ width: 320, height: 640 });
    await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);

    await page.goto(`./?lang=${lang}#analise`);
    await expect(page.locator("h1")).toHaveText(copy.analysis.title);
    await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
}

test("o idioma escolhido fica guardado", async ({ page }) => {
  await open(page, "./");
  await page.getByRole("button", { name: "FR", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.reload();
  await expect(page.locator("h1")).toHaveText(COPY.fr.hero.title);
});

test("toda página tem o selo e o copyright do autor", async ({ page }) => {
  for (const address of ["./?lang=pt", "./?lang=pt#analise"]) {
    await open(page, address);
    const foot = page.locator("footer.foot");
    await expect(foot).toContainText(SIGNATURE.pt.copyright);
    await expect(foot.getByRole("link", { name: "Vitor Guedes", exact: true })).toBeVisible();
  }
});

test("a página serve a quem está sem JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://localhost:4173/");
  await expect(page.locator("h1")).toHaveText(COPY.pt.hero.title);
  await context.close();
});

for (const address of ["./?lang=pt", "./?lang=pt#analise"]) {
  test(`acessibilidade em ${address}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, address);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`)).toEqual([]);
  });
}
