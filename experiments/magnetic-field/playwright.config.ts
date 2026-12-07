import { defineConfig, devices } from "@playwright/test";

const port = 3012;

export default defineConfig({
  testDir: "./verification",
  workers: 1,
  outputDir: "test-results/browser",
  use: { baseURL: `http://127.0.0.1:${port}`, screenshot: "only-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm.cmd run start",
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: true,
  },
});
