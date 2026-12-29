/** Imagem de compartilhamento: a abertura do próprio site em 1200 por 630.
 *
 * Uso: npm run build && npm run preview, e em outro terminal npm run share-image
 */

import { chromium } from "@playwright/test";

const address = process.argv[2] ?? "http://localhost:4173/";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({
  viewport: { width: 1200, height: 630 },
  locale: "pt-BR",
  reducedMotion: "reduce",
});
await page.goto(address);
await page.evaluate(() => document.fonts.ready);
await page.addStyleTag({
  content: `
    .topbar, .plate, .call, .hero .note, .hero figcaption { display: none; }
    .hero { min-height: 630px; align-content: center; }
    .hero h1 { font-size: 54px; }
    .hero-title::before { content: "FlightS"; display: block; margin-bottom: 18px; font-size: 26px; font-weight: 700; }
    .hero-text p { font-size: 20px; text-align: left !important; }
    .hero figure { align-self: center; }
  `,
});
await page.waitForTimeout(1500);
await page.screenshot({
  path: new URL("../public/og.jpg", import.meta.url).pathname,
  type: "jpeg",
  quality: 88,
});
await browser.close();
