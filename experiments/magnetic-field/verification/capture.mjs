import { mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const path = "test-results/review";
const baseURL = "http://127.0.0.1:3012";
await mkdir(path, { recursive: true });
const browser = await chromium.launch();
const renderers = [
  ["a", "A SVG metaballs"],
  ["b", "B Procedural contours"],
];

try {
  for (const [id, renderer] of renderers) {
    const viewport = { width: 1280, height: 900 };
    const context = await browser.newContext({
      viewport,
      recordVideo: { dir: path, size: viewport },
    });
    const page = await context.newPage();
    await page.goto(baseURL);
    await page.getByRole("radio", { name: renderer }).check();
    await page.getByLabel("Fixture").selectOption("1");
    await page.waitForFunction(
      () =>
        document.querySelector("[data-testid=field-svg]").dataset.active ===
        "false",
    );
    const arjun = page.getByRole("checkbox", { name: "Arjun Mehta" });
    await arjun.evaluate((input) => input.click());
    await page.waitForFunction(
      () =>
        document.querySelector("[data-testid=field-svg]").dataset.active ===
        "false",
    );
    await page.screenshot({ path: path + "/" + id + "-two-light.png" });
    await arjun.evaluate((input) => input.click());
    await page.waitForTimeout(155);
    await arjun.evaluate((input) => input.click());
    await page.waitForFunction(
      () =>
        document.querySelector("[data-testid=field-svg]").dataset.active ===
        "false",
    );
    const video = page.video();
    await context.close();
    await video.saveAs(path + "/" + id + "-merge-split.webm");
    await video.delete();

    const darkContext = await browser.newContext({
      viewport,
      reducedMotion: "reduce",
    });
    const dark = await darkContext.newPage();
    await dark.goto(baseURL);
    await dark.getByRole("radio", { name: renderer }).check();
    await dark.getByRole("button", { name: "Dark mode" }).click();
    await dark.getByLabel("Fixture").selectOption("20");
    await dark.screenshot({ path: path + "/" + id + "-twenty-dark.png" });
    await darkContext.close();
  }

  const mobileContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const mobile = await mobileContext.newPage();
  await mobile.goto(baseURL);
  await mobile.getByRole("button", { name: "Dark mode" }).tap();
  await mobile.getByRole("radio", { name: "B Procedural contours" }).check();
  await mobile.screenshot({ path: path + "/mobile-dark.png", fullPage: true });
  await mobileContext.close();
} finally {
  await browser.close();
}
