import { defineConfig, devices } from "@playwright/test";

// The journey needs local Supabase, the API on 127.0.0.1:8000 and the web app
// on localhost:3000 already running. CI's e2e job starts all three.
export default defineConfig({
  testDir: "./e2e",
  // Screenshot capture is a review tool, not a test (npm run screenshots).
  testIgnore: ["screenshots/**"],
  timeout: 60_000,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    // The journeys check behaviour, not motion. CI browsers have no graphics
    // chip, so the ambient layer, sparks and page wipes (Task 037a) made
    // every click wait on animation and tests ran 3 to 5 times slower.
    // Tests about motion turn it back on (e2e/theme.spec.ts).
    reducedMotion: "reduce",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
