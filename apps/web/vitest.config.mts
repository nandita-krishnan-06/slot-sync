import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    // Playwright owns e2e/; Vitest must not pick up its specs.
    exclude: ["e2e/**", "node_modules/**", ".next/**"],
  },
});
