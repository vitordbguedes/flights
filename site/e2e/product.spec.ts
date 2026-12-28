import { expect, test } from "@playwright/test";
import { COPY, open } from "./open";

const { pt } = COPY;

test("o calendário aparece na primeira tela, com datas na meta", async ({ page }) => {
  await open(page);
  const week = page.locator(".calendar .week").first();
  const box = await week.boundingBox();
  const height = page.viewportSize()?.height ?? 0;
  expect(box && box.y + box.height).toBeLessThan(height);
  await expect(page.locator("#decision-title")).toHaveText(pt.decision.alert);
  await expect(page.locator(".decision-why")).toHaveText(pt.decision.why.target);
});

test("a meta muda pelo teclado e o calendário acompanha", async ({ page }) => {
  await open(page);
  const handle = page.getByRole("slider", { name: pt.calendar.handle });
  const before = Number(await handle.getAttribute("aria-valuenow"));
  await handle.focus();
  await handle.press("ArrowDown");
  const after = Number(await handle.getAttribute("aria-valuenow"));
  expect(after).not.toBe(before);
});

test("sem a fonte, ele avisa que está cego e volta a ler", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: pt.timeline.cut }).click();
  await expect(page.locator("#decision-title")).toHaveText(pt.decision.blind);
  await page.getByRole("button", { name: pt.timeline.restore }).click();
  await page.getByRole("button", { name: pt.timeline.next, exact: true }).click();
  await expect(page.locator("#decision-title")).not.toHaveText(pt.decision.blind);
});

test("trocar a cidade refaz a vigia inteira", async ({ page, isMobile }) => {
  await open(page);
  if (isMobile) await page.getByText(pt.brief.summary).click();
  const before = await page.locator(".calendar .week-labels").first().innerText();
  await page.getByRole("combobox", { name: pt.brief.destination, exact: true }).selectOption("POA");
  await expect(page.locator(".calendar .week-labels").first()).not.toHaveText(before);
  await expect(page.locator(".file pre")).toContainText('destination = "POA"');
});

test("o conferente aprova a frase certa e derruba as outras", async ({ page }) => {
  await open(page);
  const { examples, ok, bad } = pt.writer;
  const verdict = page.locator(".verdict-result");
  await page.getByRole("button", { name: examples.good }).click();
  await expect(verdict).toHaveText(ok);
  for (const name of [examples.number, examples.promise, examples.airline]) {
    await page.getByRole("button", { name }).click();
    await expect(verdict).toHaveText(bad);
  }
});

test("a vigia real aparece quando o agente publica o arquivo", async ({ page }) => {
  await open(page);
  await expect(page.locator(".live")).toHaveCount(0);
  const reading = { at: "2027-01-04T12:00:00Z", outcome: "silence", depart: "2027-03-10" };
  await page.route("**/live.json", (route) =>
    route.fulfill({
      json: {
        status: "on",
        generated_at: "2027-01-04T14:00:00Z",
        usage: { used: 12, quota: 250 },
        watches: [
          {
            id: "rio-porto-alegre",
            origin: "GIG",
            destination: "POA",
            origin_name: "Rio de Janeiro",
            destination_name: "Porto Alegre",
            target: 780,
            ceiling: 1100,
            readings: [
              { ...reading, bound: 905 },
              { ...reading, at: "2027-01-04T14:00:00Z", bound: 868 },
            ],
            alerts: [],
          },
        ],
      },
    }),
  );
  await page.reload();
  await expect(page.locator(".live")).toContainText("Rio de Janeiro, Porto Alegre");
  await expect(page.locator(".live")).toContainText("R$ 868");
});
