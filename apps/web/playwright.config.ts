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
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
