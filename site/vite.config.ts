import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  // Caminhos relativos: o mesmo build funciona em qualquer pasta do GitHub Pages.
  base: "./",
  resolve: { alias: { "@spec": path("../spec"), "@data": path("../data") } },
  server: { fs: { allow: [path("..")] } },
  build: { target: "es2023", assetsInlineLimit: 0 },
  test: { include: ["tests/**/*.test.ts"] },
});
