import { defineConfig, devices } from "@playwright/test";

const CI = Boolean(process.env.CI);
/** Para usar um Chromium já instalado em vez do que o Playwright baixa. */
const browser = process.env.CHROMIUM_PATH;

const chromium = browser ? { launchOptions: { executablePath: browser } } : {};
const iphone = { ...devices["iPhone 15"], viewport: { width: 393, height: 660 } };

export default defineConfig({
  testDir: "e2e",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  // Testa o build publicado, não o servidor de desenvolvimento.
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: !CI,
  },
  // Chrome, Brave, Edge e Samsung usam o motor do primeiro par; todo navegador no iPhone usa WebKit.
  projects: [
    {
      name: "computador",
      testIgnore: "mobile.spec.ts",
      use: { ...devices["Desktop Chrome"], ...chromium, viewport: { width: 1440, height: 900 } },
    },
    {
      name: "celular",
      use: { ...devices["Pixel 7"], ...chromium, viewport: { width: 390, height: 844 } },
    },
    { name: "iphone", testIgnore: "product.spec.ts", use: iphone },
    { name: "safari", testMatch: "product.spec.ts", use: devices["Desktop Safari"] },
    {
      name: "firefox",
      testIgnore: "mobile.spec.ts",
      use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
