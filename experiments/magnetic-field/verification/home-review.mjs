import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const url = "http://127.0.0.1:3012/home";
const output = "test-results/home-review";
const desktop = { viewport: { width: 1366, height: 930 } };
const mobile = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const browser = await chromium.launch();
await mkdir(output, { recursive: true });

async function open(page) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function captures() {
  for (const [kind, options] of [
    ["desktop", desktop],
    ["mobile", mobile],
  ]) {
    const page = await browser.newPage(options);
    await open(page);
    await page.screenshot({
      path: output + "/" + kind + "-light.png",
      fullPage: kind === "desktop",
    });
    await page.getByRole("button", { name: "Dark mode" }).click();
    await page.locator('.tc[data-theme="dark"]').waitFor();
    await page.screenshot({
      path: output + "/" + kind + "-dark.png",
      fullPage: kind === "desktop",
    });
    if (kind === "desktop") {
      await page.locator(".tc-hero-button").click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Aditi Rao" })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Arjun Mehta" })
        .click();
      await page.waitForFunction(
        () =>
          document.querySelector("dialog [data-testid=field-svg]").dataset
            .active === "false",
      );
      await page.screenshot({ path: output + "/participant-tray.png" });
    } else {
      await page.evaluate(() => window.scrollTo(0, 326));
      await page.screenshot({ path: output + "/mobile-timeline.png" });
    }
    await page.close();
  }

  const context = await browser.newContext({
    ...desktop,
    recordVideo: { dir: output, size: { width: 1120, height: 762 } },
  });
  const page = await context.newPage();
  const video = page.video();
  await open(page);
  await page.waitForTimeout(550);
  await page.getByRole("radio", { name: "From now" }).press("Space");
  await page.waitForTimeout(450);
  await page.getByRole("radio", { name: "Day", exact: true }).press("Space");
  await page.getByRole("button", { name: "Select Aditi Rao" }).click();
  await page.locator(".tc-hero-button").click();
  const tray = page.getByRole("dialog");
  await tray.getByRole("button", { name: "Farah Khan" }).click();
  await page.waitForTimeout(750);
  await tray.getByRole("button", { name: "Aditi Rao" }).click();
  await page.waitForTimeout(400);
  await tray.getByRole("button", { name: "Prepare search" }).click();
  await page.waitForTimeout(720);
  await page.keyboard.press("Escape");
  await page.getByText("Prototype controls", { exact: true }).click();
  await page
    .getByLabel("Scenario", { exact: true })
    .selectOption("coverageEnding");
  await page.getByRole("button", { name: "+15 min", exact: true }).click();
  await page.waitForTimeout(600);
  await page.getByLabel("Scenario", { exact: true }).selectOption("stale");
  await page.getByRole("button", { name: "Retry refresh" }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(650);
  await context.close();
  await video.saveAs(output + "/interaction-sequence.webm");
  await video.delete();
}

async function profile(options, rate) {
  const page = await browser.newPage(options);
  try {
    const protocol = await page.context().newCDPSession(page);
    await protocol.send("Emulation.setCPUThrottlingRate", { rate });
    await protocol.send("Network.enable");
    await protocol.send("Network.setCacheDisabled", { cacheDisabled: true });
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      window.homeFrames = { request, count: 0 };
      window.requestAnimationFrame = (callback) =>
        request((timestamp) => {
          window.homeFrames.count++;
          callback(timestamp);
        });
      window.homeTasks = [];
      new PerformanceObserver((list) => {
        window.homeTasks.push(
          ...list.getEntries().map(({ duration }) => duration),
        );
      }).observe({ entryTypes: ["longtask"] });
    });
    await open(page);
    return await page.evaluate(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const round = (x) => Math.round(x * 10) / 10;
      const nav = performance.getEntriesByType("navigation")[0];
      const paint = Object.fromEntries(
        performance
          .getEntriesByType("paint")
          .map((entry) => [entry.name, round(entry.startTime)]),
      );
      const resources = performance.getEntriesByType("resource");
      const totals = (suffix) => {
        const selected = resources.filter((entry) =>
          new URL(entry.name).pathname.endsWith(suffix),
        );
        return {
          files: selected.length,
          encodedBytes: selected.reduce(
            (sum, entry) => sum + entry.encodedBodySize,
            0,
          ),
          decodedBytes: selected.reduce(
            (sum, entry) => sum + entry.decodedBodySize,
            0,
          ),
        };
      };
      const load = {
        domContentLoadedMs: round(nav.domContentLoadedEventEnd),
        loadMs: round(nav.loadEventEnd),
        documentEncodedBytes: nav.encodedBodySize,
        paint,
        scripts: totals(".js"),
        fonts: totals(".woff2"),
        fontFiles: resources
          .filter((entry) => entry.name.endsWith(".woff2"))
          .map((entry) => new URL(entry.name).pathname),
        longTasks: window.homeTasks.splice(0).map(round),
      };
      async function frames(work) {
        let previous,
          stop = false;
        const gaps = [];
        const start = performance.now();
        function sample(timestamp) {
          if (previous !== undefined) gaps.push(timestamp - previous);
          previous = timestamp;
          if (!stop) window.homeFrames.request(sample);
        }
        window.homeFrames.request(sample);
        await work();
        stop = true;
        await wait(55);
        const ordered = [...gaps].sort((a, b) => a - b);
        const quantile = (q) =>
          ordered.length
            ? round(ordered[Math.ceil(ordered.length * q) - 1])
            : null;
        return {
          durationMs: round(performance.now() - start),
          frames: gaps.length,
          p50Ms: quantile(0.5),
          p95Ms: quantile(0.95),
          maxMs: quantile(1),
          over25Ms: gaps.filter((gap) => gap > 25).length,
          longTasks: window.homeTasks.splice(0).map(round),
        };
      }
      const ranges = [
        ...document.querySelectorAll(".tc-canvas input[type=radio]"),
      ];
      const range = await frames(async () => {
        for (let i = 0; i < 10; i++) {
          ranges[(i + 1) % 2].click();
          await wait(90);
        }
        await wait(350);
      });
      const tray = await frames(async () => {
        document.querySelector(".tc-hero-button").click();
        const dialog = document.querySelector("dialog");
        for (let i = 0; i < 30 && !dialog.open; i++) await wait(15);
        const buttons = [...dialog.querySelectorAll(".tc-picker button")].slice(
          1,
          4,
        );
        for (let i = 0; i < 12; i++) {
          buttons[i % buttons.length].click();
          await wait(90);
        }
        const field = dialog.querySelector("[data-testid=field-svg]");
        const last = performance.now();
        while (
          field.dataset.active === "true" &&
          performance.now() - last < 5500
        )
          await wait(30);
      });
      await wait(600);
      const count = window.homeFrames.count;
      await wait(500);
      const idle = {
        callbacksOver500ms: window.homeFrames.count - count,
        fieldActive: document.querySelector("dialog [data-testid=field-svg]")
          .dataset.active,
      };
      return { load, range, tray, idle };
    });
  } finally {
    await page.close();
  }
}

try {
  const results = [];
  const captureOnly = process.argv.includes("--capture-only");
  for (let attempt = 0; !captureOnly && attempt < 3; attempt++) {
    const desktopRun = await profile(desktop, 1);
    const mobileRun = await profile(mobile, 4);
    results.push({ desktop: desktopRun, emulatedMobile4x: mobileRun });
    console.log(JSON.stringify({ attempt: attempt + 1, ...results.at(-1) }));
    await writeFile(
      output + "/measurements.json",
      JSON.stringify(results, null, 2),
    );
  }
  if (!process.argv.includes("--measure-only")) await captures();
} finally {
  await browser.close();
}
