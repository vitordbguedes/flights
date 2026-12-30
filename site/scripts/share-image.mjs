/** Imagem de compartilhamento: a abertura do próprio site em 1200 por 630.
 *
 * Uso: npm run build && npm run preview, e em outro terminal npm run share-image
 */

import { chromium } from "@playwright/test";

const address = process.argv[2] ?? "http://localhost:4173/";
/** O mesmo símbolo do rodapé, ao lado do nome do projeto. */
const symbol = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="#eef3ec"><path d="M23.07 10.26L50 86L66 48H97.96A48 48 0 1 1 23.07 10.26ZM38.52 3.39A48 48 0 0 1 66.32 4.86L51 50Z"/></svg>',
);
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
    .hero-title::before { content: "FlightS"; display: block; margin-bottom: 18px; padding-left: 44px; background: url("data:image/svg+xml,${symbol}") left center / 32px no-repeat; font-size: 26px; font-weight: 700; }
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
