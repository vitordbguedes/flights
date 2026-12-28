import { defineConfig, devices } from "@playwright/test";

const CI = Boolean(process.env.CI);
/** Para usar um Chromium já instalado em vez do que o Playwright baixa. */
const browser = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    locale: "pt-BR",
    trace: "retain-on-failure",
    ...(browser ? { launchOptions: { executablePath: browser } } : {}),
  },
  // Testa o build publicado, não o servidor de desenvolvimento.
  webServer: {
    command: "npm run preview",
    url: "http://localhost:4173",
    reuseExistingServer: !CI,
  },
  projects: [
    {
      name: "computador",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    { name: "celular", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
});
