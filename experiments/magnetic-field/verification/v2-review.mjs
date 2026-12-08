import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const root = "http://127.0.0.1:3012",
  out = "test-results/v2-review";
const devices = {
  desktop: { viewport: { width: 1366, height: 930 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
};
const browser = await chromium.launch();
await mkdir(out, { recursive: true });
async function visit(p, s) {
  await p.goto(root + s, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready.then(() => undefined));
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function captures() {
  for (const [screen, options] of Object.entries(devices)) {
    const p = await browser.newPage(options);
    for (const name of ["home", "timetable", "find", "people", "onboarding"]) {
      await visit(p, "/v2" + (name === "home" ? "" : "/" + name));
      for (const theme of ["light", "dark"]) {
        if (theme === "dark")
          await p.getByRole("button", { name: "Dark mode" }).click();
        await pause(650);
        await p.screenshot({
          path: `${out}/${screen}-${name}-${theme}.png`,
          animations: "disabled",
          fullPage: true,
        });
      }
    }
    await p.close();
  }
  async function record(name, action, options) {
    const ctx = await browser.newContext({
      ...options,
      recordVideo: { dir: out, size: options.viewport },
    });
    const p = await ctx.newPage();
    try {
      await action(p);
      await pause(650);
    } finally {
      const video = p.video();
      await ctx.close();
      await video.saveAs(out + "/" + name + ".webm");
      await video.delete();
    }
  }
  await record(
    "onboarding",
    async (p) => {
      await visit(p, "/v2/onboarding");
      await pause(1100);
      await p.getByRole("button", { name: "Get started" }).click();
      await pause(650);
      await p.getByRole("button", { name: "Continue with Email" }).click();
      await p
        .getByLabel("Display name")
        .pressSequentially("Nila Rao", { delay: 85 });
      await p.getByLabel("Unique username").fill("nila_rao");
      await p
        .getByRole("combobox", { name: /^University/ })
        .fill("Art University");
      await p.getByRole("button", { name: "Continue" }).click();
      await pause(700);
      await p.getByRole("button", { name: "Skip optional details" }).click();
      await pause(800);
      await p.getByRole("button", { name: "Enter Home" }).click();
    },
    devices.desktop,
  );
  await record(
    "cross-page",
    async (p) => {
      await visit(p, "/v2");
      await pause(800);
      await p.getByRole("button", { name: "From now" }).click();
      await pause(700);
      await p.getByRole("button", { name: "Day", exact: true }).click();
      await pause(500);
      await p.getByRole("button", { name: "Find a Slot", exact: true }).click();
      await pause(750);
      const dialog = p.getByRole("dialog");
      await dialog.getByRole("button", { name: /Aditi Rao/ }).click();
      await pause(700);
      await dialog.getByRole("button", { name: /Arjun Mehta/ }).click();
      await pause(750);
      await dialog.getByRole("link", { name: "Open Find a Slot" }).click();
      await p.getByRole("button", { name: /Find common time/ }).click();
      await pause(900);
      await p.getByRole("button", { name: "Calendar", exact: true }).click();
      await pause(650);
      await p.getByRole("navigation").getByText("Timetable").click();
      await p
        .getByRole("button", { name: "Data Structures", exact: false })
        .first()
        .click();
      await pause(700);
      await p.getByRole("button", { name: "Cancel", exact: true }).click();
      await p.getByRole("navigation").getByText("People").click();
      await p.getByRole("button", { name: "Groups", exact: true }).click();
      await p.locator("summary").filter({ hasText: "Design Studio" }).click();
      await pause(800);
      await p.getByRole("button", { name: "Dark mode" }).click();
    },
    devices.desktop,
  );
  await record(
    "mobile-score",
    async (p) => {
      await visit(p, "/v2");
      await p.getByRole("button", { name: "From now" }).click();
      await pause(550);
      await p.getByRole("button", { name: "Find a Slot", exact: true }).click();
      await p
        .getByRole("dialog")
        .getByRole("button", { name: /Farah/ })
        .click();
      await pause(750);
      await p.getByRole("button", { name: "Close participants" }).click();
      await pause(360);
      await p.getByRole("navigation").getByText("People").click();
      await p.getByRole("button", { name: /Discover/ }).click();
      await p.getByLabel("Exact username").fill("maya.iyer");
      await p.getByRole("button", { name: "Send friend request" }).click();
    },
    devices.mobile,
  );
}
async function measure(screen, version) {
  const p = await browser.newPage(devices[screen]),
    cdp = await p.context().newCDPSession(p);
  await cdp.send("Emulation.setCPUThrottlingRate", {
    rate: screen === "mobile" ? 4 : 1,
  });
  await p.addInitScript(() => {
    window.tasks = [];
    new PerformanceObserver((list) =>
      window.tasks.push(
        ...list.getEntries().map((e) => Math.round(e.duration)),
      ),
    ).observe({ entryTypes: ["longtask"] });
    const raf = requestAnimationFrame.bind(window);
    window.appFrames = 0;
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        window.appFrames++;
        cb(t);
      });
    window.beginSample = () => {
      window.tasks.length = 0;
      const gaps = [];
      let last, handle;
      const sample = (t) => {
        if (last) gaps.push(t - last);
        last = t;
        handle = raf(sample);
      };
      handle = raf(sample);
      window.endSample = () => {
        cancelAnimationFrame(handle);
        gaps.sort((a, b) => a - b);
        const q = (v) =>
          +(gaps[Math.max(0, Math.ceil(gaps.length * v) - 1)] || 0).toFixed(1);
        return {
          frames: gaps.length,
          p50: q(0.5),
          p95: q(0.95),
          max: q(1),
          over25: gaps.filter((v) => v > 25).length,
          longTasks: [...window.tasks],
        };
      };
    };
  });
  const v2 = version === "v2";
  try {
    await visit(p, v2 ? "/v2" : "/home");
    const data = await p.evaluate(() => {
      const r = performance.getEntriesByType("resource"),
        bytes = (ext) =>
          r
            .filter((v) => new URL(v.name).pathname.endsWith(ext))
            .reduce((s, e) => s + e.encodedBodySize, 0);
      return {
        js: bytes(".js"),
        fonts: bytes(".woff2"),
        document: performance.getEntriesByType("navigation")[0].encodedBodySize,
        fcp: performance.getEntriesByName("first-contentful-paint")[0]
          ?.startTime,
        longTasks: [...window.tasks],
      };
    });
    async function sample(action) {
      await p.evaluate(() => window.beginSample());
      await action();
      return p.evaluate(() => window.endSample());
    }
    data.range = await sample(() =>
      p.evaluate(async (second) => {
        const items = document.querySelectorAll(
          second
            ? ".home-tools .cg-segment button"
            : ".tc-canvas input[type=radio]",
        );
        for (let i = 0; i < 10; i++) {
          items[(i + 1) % 2].click();
          await new Promise((r) => setTimeout(r, 90));
        }
        await new Promise((r) => setTimeout(r, 350));
      }, v2),
    );
    data.tray = await sample(async () => {
      data.open = await p.evaluate(async (second) => {
        const start = performance.now();
        document
          .querySelector(second ? ".home-tools .cg-primary" : ".tc-hero-button")
          .click();
        const wait = () => new Promise((r) => setTimeout(r, 8));
        while (
          !document.querySelector("dialog[open] button[aria-pressed]") &&
          performance.now() - start < 5000
        )
          await wait();
        const controls = performance.now() - start;
        while (
          !document.querySelector(
            "dialog [data-testid=field-svg][data-active]",
          ) &&
          performance.now() - start < 5000
        )
          await wait();
        return {
          controls: Math.round(controls),
          field: Math.round(performance.now() - start),
        };
      }, v2);
      await p.evaluate(async (second) => {
        const buttons = [
          ...document.querySelectorAll(
            second ? "dialog .cg-chips button" : "dialog .tc-picker button",
          ),
        ].slice(1, 4);
        for (let i = 0; i < 12; i++) {
          buttons[i % buttons.length].click();
          await new Promise((r) => setTimeout(r, 90));
        }
        const start = performance.now();
        while (
          document.querySelector("dialog [data-testid=field-svg]").dataset
            .active === "true" &&
          performance.now() - start < 5500
        )
          await new Promise((r) => setTimeout(r, 30));
      }, v2);
    });
    await pause(600);
    data.idle = await p.evaluate(async () => {
      const n = window.appFrames;
      await new Promise((r) => setTimeout(r, 500));
      return window.appFrames - n;
    });
    if (v2) {
      data.navigation = await sample(async () => {
        await p.locator("dialog a").click();
        await p.getByRole("navigation").getByText("People").click();
        await p.getByRole("button", { name: /Discover/ }).click();
        await pause(450);
      });
      data.onboarding = await sample(async () => {
        await p.getByRole("link", { name: "Open profile setup" }).click();
        await p.getByRole("button", { name: "Get started" }).click();
        await pause(400);
        await p.getByRole("button", { name: "Continue with Google" }).click();
        await pause(400);
      });
    }
    return { version, screen, ...data };
  } finally {
    await p.close();
  }
}
try {
  if (process.argv.includes("--profile")) {
    const results = [];
    for (let i = 0; i < 3; i++)
      for (const screen of Object.keys(devices))
        for (const version of ["v1", "v2"]) {
          const row = await measure(screen, version);
          results.push(row);
          console.log(version, screen, i, row.fcp, row.tray.p95);
          await writeFile(
            out + "/profile.json",
            JSON.stringify(results, null, 2),
          );
        }
  } else await captures();
} finally {
  await browser.close();
}
