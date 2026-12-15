import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Screenshots for design review (Task 034i, plan D11): `npm run
// screenshots`. Only e2e/screenshots runs here, and the browser tests
// never run it.
export default defineConfig({
  ...base,
  testDir: "./e2e/screenshots",
  testIgnore: [],
  reporter: "list",
});
