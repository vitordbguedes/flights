/** O celular em pé e deitado: tudo cabe, dá para tocar e nada some ao girar. */

import { expect, test, type Page } from "@playwright/test";
import { COPY, open, overflow } from "./open";

const { pt } = COPY;
const SCREENS = [
  { width: 320, height: 568 },
  { width: 360, height: 740 },
  { width: 430, height: 932 },
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 932, height: 430 },
  { width: 768, height: 1024 },
];
const PAGES = ["produto", "analise", "minha-viagem"];

/** Botões e campos baixos demais para o dedo, ou com letra que faz o iPhone aproximar a tela. */
const hard = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("button, select, input, textarea, summary")].flatMap(
      (item) => {
        const { height } = item.getBoundingClientRect();
        const field = item.matches("select, input, textarea");
        const size = parseFloat(getComputedStyle(item).fontSize);
        const bad = height > 0 && (height < 40 || (field && size < 16));
        return bad ? [`${item.tagName} ${item.textContent.slice(0, 20)} ${height} ${size}`] : [];
      },
    ),
  );

for (const name of PAGES) {
  test(`${name} cabe em pé e deitado, com alvos para o dedo`, async ({ page }) => {
    const problems = await open(page, `./?lang=pt#${name}`);
    if (name === "minha-viagem") {
      await page.getByRole("button", { name: pt.own.verdict.example }).click();
    }
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      const label = `${screen.width}x${screen.height}`;
      await expect.poll(() => overflow(page), { message: label }).toBeLessThanOrEqual(0);
      expect(await hard(page), label).toEqual([]);
    }
    expect(problems).toEqual([]);
  });
}

test("o menu do celular leva às mesmas páginas do computador", async ({ page }) => {
  await open(page);
  const menu = page.getByRole("navigation", { name: "FlightS" });
  await menu.getByRole("link", { name: pt.nav.analysis }).tap();
  await expect(page.locator("h1")).toHaveText(pt.analysis.title);
  await menu.getByRole("link", { name: pt.nav.home }).tap();
  await menu.getByRole("link", { name: pt.own.nav }).tap();
  await expect(page.locator("h1")).toHaveText(pt.own.title);
});

test("girar o aparelho mostra os campos da viagem e mantém o que foi escrito", async ({ page }) => {
  await open(page);
  const destination = page.getByRole("combobox", { name: pt.brief.destination, exact: true });
  await expect(destination).toBeHidden();
  await page.setViewportSize({ width: 844, height: 390 });
  await destination.selectOption("POA");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".brief-summary")).toContainText("Porto Alegre");

  await page.goto("./?lang=pt#minha-viagem");
  const origin = page.getByLabel(pt.own.trip.origin, { exact: true });
  await origin.fill("Recife");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(origin).toHaveValue("Recife");
});

test("a meta muda com o toque", async ({ page }) => {
  await open(page);
  const handle = page.getByRole("slider", { name: pt.calendar.handle });
  await expect(handle).toBeVisible();
  const box = await handle.boundingBox();
  if (!box) throw new Error("sem alça");
  const before = await handle.getAttribute("aria-valuenow");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const touch = { pointerId: 1, pointerType: "touch", isPrimary: true, bubbles: true, clientX: x };
  await page.evaluate(() => {
    // O ponteiro do teste não existe para o navegador, que recusaria a captura.
    Element.prototype.setPointerCapture = () => undefined;
  });
  await handle.dispatchEvent("pointerdown", { ...touch, clientY: y, button: 0 });
  await handle.dispatchEvent("pointermove", { ...touch, clientY: y - 14 });
  await expect.poll(() => handle.getAttribute("aria-valuenow")).not.toBe(before);
  await handle.dispatchEvent("pointerup", { ...touch, clientY: y - 14 });
});

test("nenhuma barra encosta no número do dia", async ({ page }) => {
  await open(page);
  const touching = await page.evaluate(
    () =>
      [...document.querySelectorAll(".week")].filter((week) => {
        const plot = week.querySelector(".week-plot")?.getBoundingClientRect().top ?? 0;
        return [...week.querySelectorAll(".week-labels i")].some((day) => {
          const box = day.getBoundingClientRect();
          // A letra ocupa os 12 px do meio da linha.
          return (box.top + box.bottom) / 2 + 6 > plot;
        });
      }).length,
  );
  expect(touching).toBe(0);
});
