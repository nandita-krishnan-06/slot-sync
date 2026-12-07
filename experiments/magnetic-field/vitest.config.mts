import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["field/**/*.test.ts", "app/home/**/*.test.ts"] },
});
