import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { COPY, open, overflow } from "./open";

const { own } = COPY.pt;
const PAGE = "./?lang=pt#minha-viagem";

const field = (page: Page, name: string) => page.getByLabel(name, { exact: false }).first();

async function describeTrip(page: Page) {
  await page.getByLabel(own.trip.origin, { exact: true }).fill("Recife");
  await page.getByLabel(own.trip.destination, { exact: true }).fill("São Paulo");
  await field(page, own.trip.target).fill("900");
  await field(page, own.trip.target).blur();
}

async function note(page: Page, fare: string) {
  await field(page, own.price.fare).fill(fare);
  await page.getByRole("button", { name: own.price.add }).click();
}

test("a pessoa chega pela abertura, anota preços e recebe a decisão", async ({ page }) => {
  const problems = await open(page);
  await page.getByRole("link", { name: own.call }).click();
  await expect(page.locator("h1")).toHaveText(own.title);
  await describeTrip(page);
  await note(page, "980");
  await expect(page.locator("#decision-title")).toHaveText(own.verdict.wait);
  await note(page, "600");
  await expect(page.locator("#decision-title")).toHaveText(own.verdict.buy);
  await expect(page.locator(".message")).toContainText("R$ 860");

  await page.reload();
  await expect(page.locator("#decision-title")).toHaveText(own.verdict.buy);
  await expect(page.locator(".own-table tbody tr")).toHaveCount(2);
  await expect(page.locator(".file pre")).toContainText('destination = "GRU"');
  expect(problems).toEqual([]);
});

test("sem origem e destino, ele diz o que falta", async ({ page }) => {
  await open(page, PAGE);
  await note(page, "500");
  await expect(page.getByRole("alert")).toHaveText(own.price.need);
  await expect(page.locator(".own-table")).toHaveCount(0);
});

test("o lembrete e a planilha são baixados", async ({ page }) => {
  await open(page, PAGE);
  await describeTrip(page);
  await note(page, "600");
  for (const [name, file] of [
    [own.tools.remind, "flights.ics"],
    [own.tools.table, "flights.csv"],
  ] as const) {
    const waiting = page.waitForEvent("download");
    await page.getByRole("button", { name }).click();
    expect((await waiting).suggestedFilename()).toBe(file);
  }
});

test("o exemplo avisa que é simulado e não fica guardado", async ({ page }) => {
  await open(page, PAGE);
  await page.getByRole("button", { name: own.verdict.example }).click();
  await expect(page.getByRole("status")).toContainText(own.verdict.exampleNote);
  await expect(page.locator("#decision-title")).toHaveText(own.verdict.buy);
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.target.join(" ")}`)).toEqual([]);
  await page.reload();
  await expect(page.locator(".own-empty")).toBeVisible();
});

test("a página cabe em 320 px nos cinco idiomas", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const lang of ["pt", "en", "es", "it", "fr"] as const) {
    await page.goto(`./?lang=${lang}#minha-viagem`);
    await expect(page.locator("h1")).toHaveText(COPY[lang].own.title);
    await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0);
  }
});
