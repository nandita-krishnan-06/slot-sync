import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const origin = "http://127.0.0.1:3012";
const output = "test-results/interactions-review";
const reference = process.argv.includes("--reference");
const desktop = { viewport: { width: 1280, height: 900 } };
const mobile = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
await mkdir(output, { recursive: true });
const browser = await chromium.launch();

async function bundle(route) {
  const page = await browser.newPage(desktop);
  try {
    await page.goto(origin + route, { waitUntil: "networkidle" });
    return await page.evaluate(() => {
      const scripts = performance
        .getEntriesByType("resource")
        .filter((entry) => new URL(entry.name).pathname.endsWith(".js"));
      return {
        files: scripts.length,
        encodedBytes: scripts.reduce(
          (sum, script) => sum + script.encodedBodySize,
          0,
        ),
        decodedBytes: scripts.reduce(
          (sum, script) => sum + script.decodedBodySize,
          0,
        ),
      };
    });
  } finally {
    await page.close();
  }
}

async function profile(options, throttle = 1) {
  const page = await browser.newPage(options);
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      window.reviewFrames = { request, callbacks: 0 };
      window.requestAnimationFrame = (callback) =>
        request((timestamp) => {
          window.reviewFrames.callbacks++;
          callback(timestamp);
        });
    });
    await page.goto(origin + "/interactions", { waitUntil: "networkidle" });
    return await page.evaluate(async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const quantile = (values, q) => {
        const sorted = [...values].sort((a, b) => a - b);
        return Math.round(sorted[Math.ceil(sorted.length * q) - 1] * 10) / 10;
      };
      const actions = {
        layout: [document.querySelector(".iq-toolbar-actions button")],
        tabs: [...document.querySelectorAll(".iq-tabs [role=tab]")],
        participants: [...document.querySelectorAll(".iq-roster button")].slice(
          2,
          6,
        ),
      };
      const svg = document.querySelector("[data-testid=field-svg]");
      const results = {};
      for (const [name, buttons] of Object.entries(actions)) {
        buttons[0].scrollIntoView({ block: "center" });
        await wait(200);
        const intervals = [];
        let previous;
        let sample = true;
        function record(timestamp) {
          if (previous !== undefined) intervals.push(timestamp - previous);
          previous = timestamp;
          if (sample) window.reviewFrames.request(record);
        }
        window.reviewFrames.request(record);
        let lastInput;
        for (let i = 0; i < 12; i++) {
          lastInput = performance.now();
          buttons[i % buttons.length].click();
          await wait(90);
        }
        const postInput = performance.now();
        if (name === "participants") {
          while (
            svg.dataset.active === "true" &&
            performance.now() - postInput < 5000
          ) {
            await wait(30);
          }
        } else {
          await wait(400);
        }
        const settledAfterMs = Math.round(performance.now() - lastInput);
        sample = false;
        await wait(65);
        results[name] = {
          frames: intervals.length,
          p50Ms: quantile(intervals, 0.5),
          p95Ms: quantile(intervals, 0.95),
          over25Ms: intervals.filter((interval) => interval > 25).length,
          ...(name === "participants" && {
            settleAfterInputMs: settledAfterMs,
          }),
        };
      }
      await wait(500);
      const before = window.reviewFrames.callbacks;
      await wait(500);
      return {
        ...results,
        appAnimationCallbacksOver500msAtRest:
          window.reviewFrames.callbacks - before,
        fieldActiveAtRest: svg.dataset.active,
      };
    });
  } finally {
    await page.close();
  }
}

async function capture() {
  const context = await browser.newContext({
    ...desktop,
    recordVideo: { dir: output, size: { width: 1100, height: 774 } },
  });
  const page = await context.newPage();
  const video = page.video();
  await page.goto(origin + "/interactions", { waitUntil: "networkidle" });
  await page.locator(".iq-reveal summary").click();
  await page.waitForTimeout(320);
  await page.screenshot({
    path: output + "/desktop-light.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Timetable", exact: true }).click();
  await page.getByText("Week", { exact: true }).click();
  await page.getByRole("button", { name: "Sort by course" }).click();
  await page.waitForTimeout(460);
  await page.getByRole("link", { name: "Find a Slot", exact: true }).click();
  await page.getByText("Calendar", { exact: true }).click();
  await page.getByText("Failure", { exact: true }).click();
  await page.getByRole("button", { name: "Save timetable" }).click();
  await page.getByText("Save failed.").waitFor();
  await page.getByText("Success", { exact: true }).click();
  await page.getByRole("button", { name: "Retry save" }).click();
  await page.getByText("Sample saved.").waitFor();
  await page.getByRole("link", { name: "People", exact: true }).click();
  await page.getByRole("tab", { name: "Groups" }).click();
  await page.getByText("Studio group").click();
  await page.getByRole("button", { name: "Farah Khan", exact: true }).click();
  await page.waitForTimeout(640);
  await page.getByRole("button", { name: "Remove Farah Khan" }).click();
  await page.waitForTimeout(460);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: output + "/desktop-dark.png", fullPage: true });
  await context.close();
  await video.saveAs(output + "/interaction-sequence.webm");
  await video.delete();

  const touch = await browser.newPage(mobile);
  await touch.goto(origin + "/interactions", { waitUntil: "networkidle" });
  await touch.screenshot({ path: output + "/mobile-light.png" });
  await touch.getByRole("link", { name: "People", exact: true }).tap();
  await touch.getByRole("button", { name: "Dark mode" }).tap();
  await touch.getByRole("link", { name: "People", exact: true }).tap();
  await touch.screenshot({ path: output + "/mobile-dark.png" });
  await touch.close();
}

try {
  const result = {
    bundles: {
      field: await bundle("/"),
      interactions: await bundle("/interactions"),
    },
  };
  result.desktop = await profile(desktop);
  result.emulatedMobile4x = await profile(mobile, 4);
  await writeFile(
    output + (reference ? "/reference.json" : "/measurements.json"),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
  if (!reference && !process.argv.includes("--measure-only")) await capture();
} finally {
  await browser.close();
}
