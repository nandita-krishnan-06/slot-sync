import { mkdir, writeFile } from "node:fs/promises";
import { availableParallelism, cpus, platform, release } from "node:os";
import { chromium } from "@playwright/test";

const baseURL = "http://127.0.0.1:3012";
const approved = process.argv.includes("--approved");
const quick = process.argv.includes("--quick");
const materialComparison = process.argv.includes("--materials");
const sampleCount = quick ? 1 : materialComparison || approved ? 3 : 10;
const counts = quick
  ? [2]
  : materialComparison || approved
    ? [2, 20]
    : [1, 2, 3, 6, 10, 20];
const measureName = "magnetic-field:update";
const marker = "field-trial-start";
const output = approved
  ? "test-results/approved-profile"
  : materialComparison
    ? "test-results/material-profile"
    : "test-results/profile";
const profiles = [
  {
    name: "desktop",
    rate: 1,
    options: { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 },
  },
  {
    name: "mobile-emulated",
    rate: 4,
    options: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  },
];
const renderers = approved
  ? [
      {
        name: "Approved Common Ground",
        label: "A SVG metaballs",
        material: "overlap",
      },
    ]
  : materialComparison
    ? [
        {
          name: "Monochrome",
          label: "A SVG metaballs",
          material: "monochrome",
        },
        {
          name: "Overlap layers",
          label: "A SVG metaballs",
          material: "overlap",
        },
        {
          name: "Overlap fill",
          label: "A SVG metaballs",
          material: "overlap",
          controlled: true,
        },
        {
          name: "Chromatic seams",
          label: "A SVG metaballs",
          material: "seams",
        },
      ]
    : [
        { name: "A", label: "A SVG metaballs" },
        { name: "B", label: "B Procedural contours" },
      ];

const percentile = (values, p) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(sorted.length * p) - 1] * 100) / 100;
};
const sum = (values) =>
  Math.round(values.reduce((total, next) => total + next, 0) * 100) / 100;

function describeFrames(transitions) {
  const frames = transitions.flatMap(({ frames }) => frames);
  const deltas = transitions.flatMap(({ frames }) =>
    frames
      .slice(1)
      .map((frame, index) => frame.startTime - frames[index].startTime),
  );
  return {
    frames: frames.length,
    intervals: deltas.length,
    medianIntervalMs: percentile(deltas, 0.5),
    p95IntervalMs: percentile(deltas, 0.95),
    estimatedMissed60HzFrames: deltas.reduce(
      (total, ms) => total + Math.max(0, Math.round(ms / (1000 / 60)) - 1),
      0,
    ),
    intervalsOver33_3Ms: deltas.filter((ms) => ms > 33.3).length,
    p95FieldJsMs: percentile(
      frames.map(({ duration }) => duration),
      0.95,
    ),
    medianInputToFirstUpdateMs: percentile(
      transitions
        .filter(({ frames }) => frames.length)
        .map(({ start, frames }) => frames[0].startTime - start),
      0.5,
    ),
    p95InputToFirstUpdateMs: percentile(
      transitions
        .filter(({ frames }) => frames.length)
        .map(({ start, frames }) => frames[0].startTime - start),
      0.95,
    ),
    p95SettleMs: percentile(
      transitions.map(({ start, end }) => end - start),
      0.95,
    ),
  };
}

async function trace(cdp, action) {
  const events = [];
  const add = ({ value }) => events.push(...value);
  cdp.on("Tracing.dataCollected", add);
  await cdp.send("Tracing.start", {
    transferMode: "ReportEvents",
    categories:
      "devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,cc",
  });
  let result;
  const complete = new Promise((resolve) =>
    cdp.once("Tracing.tracingComplete", resolve),
  );
  try {
    result = await action();
  } finally {
    await cdp.send("Tracing.end");
    await complete;
    cdp.off("Tracing.dataCollected", add);
  }

  const trialStart = events.find(({ name }) => name === marker);
  const trialEnd = events.find(({ name }) => name === "field-trial-end");
  const inTrial = (event) =>
    trialStart &&
    trialEnd &&
    event.ts >= trialStart.ts &&
    event.ts <= trialEnd.ts;
  const main = events.filter(
    (event) =>
      event.pid === trialStart?.pid &&
      event.tid === trialStart?.tid &&
      inTrial(event) &&
      event.ph === "X",
  );
  const total = (name) =>
    sum(
      main
        .filter((event) => event.name === name)
        .map((event) => event.dur / 1000),
    );
  const paint = main.filter(({ name }) => name === "Paint");
  const raster = events.filter(
    (event) =>
      event.name === "RasterTask" &&
      event.ph === "X" &&
      event.pid === trialStart?.pid &&
      inTrial(event),
  );
  return {
    ...result,
    rendering: {
      rendererMainThreadFound: Boolean(trialStart && trialEnd),
      paintEvents: paint.length,
      mainPaintTotalMs: total("Paint"),
      mainPrePaintTotalMs: total("PrePaint"),
      mainLayoutTotalMs: total("Layout"),
      p95PaintEventMs: percentile(
        paint.map((event) => event.dur / 1000),
        0.95,
      ),
      rendererRasterTaskCount: raster.length,
      rendererRasterCpuTotalMs: sum(raster.map((event) => event.dur / 1000)),
    },
  };
}

async function prepare(page, count, { label, material, controlled }) {
  await page.getByRole("radio", { name: "Reduced" }).check();
  await page.getByRole("radio", { name: label }).check();
  if (material) {
    await page.getByLabel("Material", { exact: true }).selectOption(material);
    if (material === "overlap") {
      const tuning = page.getByText("Material tuning", { exact: true });
      await tuning.click();
      await page
        .getByLabel("Compositing")
        .selectOption(controlled ? "controlled" : "translucent");
      await tuning.click();
    }
  }
  await page.getByLabel("Fixture").selectOption(String(count));
  await page
    .getByRole("checkbox")
    .nth(count - 1)
    .evaluate((input) => input.click());
  await page
    .getByRole("radio", {
      name: materialComparison || approved ? "Common Ground" : "Magnetic",
    })
    .check();
  await page.getByRole("radio", { name: "System" }).check();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId("field-svg").scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
}

async function measure(page, count, repeats) {
  return page.evaluate(
    async ({ index, repeats, name, marker }) => {
      const input = document.querySelectorAll(".person input")[index];
      const stage = document.querySelector("[data-testid=field-svg]");
      const nextFrame = () => new Promise(requestAnimationFrame);
      const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const frames = () =>
        performance
          .getEntriesByName(name)
          .map(({ startTime, duration }) => ({ startTime, duration }));

      function clickAndSettle() {
        return new Promise((resolve, reject) => {
          let started = false;
          const timeout = setTimeout(() => {
            observer.disconnect();
            reject(new Error("Animation did not settle"));
          }, 4000);
          const observer = new MutationObserver(() => {
            if (stage.dataset.active === "true") started = true;
            if (started && stage.dataset.active === "false") {
              clearTimeout(timeout);
              observer.disconnect();
              resolve(performance.now());
            }
          });
          observer.observe(stage, {
            attributes: true,
            attributeFilter: ["data-active"],
          });
          input.click();
        });
      }

      async function transition(kind) {
        await nextFrame();
        performance.clearMeasures(name);
        const start = performance.now();
        const end = await clickAndSettle();
        const samples = frames();
        if (!samples.length) throw new Error("No SVG frames were sampled");
        return { kind, start, end, frames: samples };
      }

      // One warm pair precedes the readings.
      await transition("entry");
      await transition("exit");
      performance.mark(marker);
      const transitions = [];
      for (let i = 0; i < repeats; i++) {
        transitions.push(await transition("entry"));
        transitions.push(await transition("exit"));
      }
      performance.mark("field-trial-end");

      performance.clearMeasures(name);
      const burstStart = performance.now();
      for (let i = 0; i < 20; i++) {
        input.click();
        await delay(100);
      }
      const deadline = performance.now() + 3500;
      while (stage.dataset.active === "true" && performance.now() < deadline)
        await nextFrame();
      const burst = {
        start: burstStart,
        end: performance.now(),
        frames: frames(),
        settled: stage.dataset.active === "false",
      };
      await delay(150);
      const idleFrames = frames().length - burst.frames.length;
      const start = performance.getEntriesByName(marker).at(-1).startTime;
      const end = performance
        .getEntriesByName("field-trial-end")
        .at(-1).startTime;
      const longTasks = window.profileLongTasks.filter(
        ({ startTime }) => startTime >= start && startTime <= end,
      );
      return { transitions, burst, idleFrames, longTasks };
    },
    { index: count - 1, repeats, name: measureName, marker },
  );
}

async function pointerTrial(page) {
  const stage = page.getByTestId("field-svg");
  const bounds = await stage.boundingBox();
  await page.evaluate((name) => performance.clearMeasures(name), measureName);
  await page.mouse.move(
    bounds.x + bounds.width * 0.33,
    bounds.y + bounds.height * 0.53,
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.65,
    bounds.y + bounds.height * 0.46,
    { steps: 14 },
  );
  await page.mouse.move(2, 2);
  await page.waitForFunction(
    () =>
      document.querySelector("[data-testid=field-svg]").dataset.active ===
      "false",
  );
  return page.evaluate(
    (name) => performance.getEntriesByName(name).length,
    measureName,
  );
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch();
const results = {
  version: browser.version(),
  hardware: {
    cpu: cpus()[0].model,
    platform: platform(),
    release: release(),
    logicalCpus: availableParallelism(),
  },
  repetitions: sampleCount,
  cases: [],
  diagnostics: [],
};
try {
  for (const profile of profiles) {
    const context = await browser.newContext(profile.options);
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.profileLongTasks = [];
      new PerformanceObserver((entries) =>
        window.profileLongTasks.push(
          ...entries
            .getEntries()
            .map(({ startTime, duration }) => ({ startTime, duration })),
        ),
      ).observe({ type: "longtask", buffered: true });
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.rate });
    await page.goto(baseURL + "/?profile=1");
    await page.waitForFunction(
      () =>
        document.querySelector("[data-testid=field-svg]").dataset.lobes === "3",
    );

    for (const renderer of renderers) {
      const memory = async () => {
        await cdp.send("HeapProfiler.collectGarbage");
        const { usedSize } = await cdp.send("Runtime.getHeapUsage");
        return {
          heapBytes: usedSize,
          ...(await cdp.send("Memory.getDOMCounters")),
        };
      };
      const before = await memory();
      for (const count of counts) {
        await prepare(page, count, renderer);
        const { transitions, burst, longTasks, idleFrames, rendering } =
          await trace(cdp, () => measure(page, count, sampleCount));
        const row = {
          profile: profile.name,
          renderer: renderer.name,
          count,
          merge: describeFrames(
            transitions.filter(({ kind }) => kind === "entry"),
          ),
          split: describeFrames(
            transitions.filter(({ kind }) => kind === "exit"),
          ),
          combined: describeFrames(transitions),
          burst: { ...describeFrames([burst]), settled: burst.settled },
          idleFrames,
          longTasks,
          rendering,
        };
        results.cases.push(row);
        await writeFile(
          output + "/measurements.json",
          JSON.stringify(results, null, 2),
        );
        console.log(
          profile.name,
          renderer.name,
          count,
          JSON.stringify({
            p95: row.combined.p95IntervalMs,
            js: row.combined.p95FieldJsMs,
            missed: row.combined.estimatedMissed60HzFrames,
            paint: row.rendering.mainPaintTotalMs,
            idle: idleFrames,
          }),
        );
      }
      await prepare(page, 3, renderer);
      const pointerFrames =
        profile.rate === 1 ? await pointerTrial(page) : null;
      await page.getByRole("button", { name: "Reset" }).click();
      const after = await memory();
      const jsEncodedBytes = await page.evaluate(() =>
        performance
          .getEntriesByType("resource")
          .filter(({ name }) => new URL(name).pathname.endsWith(".js"))
          .reduce((total, { encodedBodySize }) => total + encodedBodySize, 0),
      );
      results.diagnostics.push({
        profile: profile.name,
        renderer: renderer.name,
        pointerFrames,
        before,
        after,
        jsEncodedBytes,
      });
    }
    await context.close();
  }
  await writeFile(
    output + "/measurements.json",
    JSON.stringify(results, null, 2),
  );
} finally {
  await browser.close();
}
