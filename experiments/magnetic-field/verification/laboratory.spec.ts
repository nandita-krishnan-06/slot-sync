import { expect, type Page, test } from "@playwright/test";
import { build } from "vite";

test("mouse selection, equivalent renderer controls, themes, reset and no horizontal overflow", async ({
  page,
}) => {
  await page.goto("/");
  const stage = page.getByTestId("field-svg");
  const farah = page.getByRole("checkbox", { name: "Farah Khan" });
  await farah.click();
  await expect(farah).toBeChecked();
  await expect(
    page.getByRole("list", { name: "Selected names" }),
  ).toContainText("Farah Khan");
  await expect(page.getByText("4 selected")).toBeVisible();
  await page.getByRole("radio", { name: "B Procedural contours" }).check();
  await expect(stage.locator("[data-contour]")).toHaveAttribute(
    "d",
    /[MQ].*Z$/,
  );
  await page.getByLabel("Fixture").selectOption("20");
  await expect(page.getByText("20 selected")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Selected names" }).getByRole("listitem"),
  ).toHaveCount(20);
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(stage).toHaveAttribute("data-lobes", "6");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-theme", "light");
  await expect(page.getByText("3 selected")).toBeVisible();
  await expect(
    page.getByRole("radio", { name: "A SVG metaballs" }),
  ).toBeChecked();
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("Common Ground is the default and reset restores its trajectory controls", async ({
  page,
}) => {
  await page.goto("/");
  const common = page.getByRole("radio", { name: "Common Ground" });
  const verifyDefaults = async () => {
    await expect(common).toBeChecked();
    await expect(
      page.getByRole("radio", { name: "A SVG metaballs" }),
    ).toBeChecked();
    await expect(page.getByLabel("Material", { exact: true })).toHaveValue(
      "overlap",
    );
    await expect(page.getByLabel("Compositing")).toHaveValue("translucent");
    await expect(
      page.getByRole("slider", { name: "Layer opacity" }),
    ).toHaveValue("0.85");
    for (const [name, value] of Object.entries({
      Stiffness: "130",
      Damping: "14",
      Mass: "1.65",
      Attraction: "0.8",
      "Convergence speed": "0.7",
      "Bridge threshold": "0.42",
      "Cursor response": "0.03",
      "Persistent lobes": "6",
    }))
      await expect(page.getByRole("slider", { name, exact: true })).toHaveValue(
        value,
      );
  };
  await page.getByText("Advanced tuning", { exact: true }).click();
  await page.getByText("Material tuning", { exact: true }).click();
  await verifyDefaults();
  const entry = page.getByRole("slider", { name: "Entry distance multiplier" });
  const exit = page.getByRole("slider", { name: "Exit distance multiplier" });
  const stretch = page.getByRole("slider", {
    name: "Directional stretch multiplier",
  });
  await expect(entry).toHaveValue("1.55");
  await expect(exit).toHaveValue("1.65");
  await expect(stretch).toHaveValue("1.3");
  await entry.press("ArrowLeft");
  await expect(entry).toHaveValue("1.5");
  await page.getByRole("radio", { name: "Sculptural" }).check();
  await expect(entry).toHaveValue("1");
  await expect(exit).toHaveValue("1");
  await expect(stretch).toHaveValue("1");
  await page.getByRole("button", { name: "Reset" }).click();
  await verifyDefaults();
  await expect(entry).toHaveValue("1.55");
  await expect(exit).toHaveValue("1.65");
  await expect(stretch).toHaveValue("1.3");
});

test("material changes keep the selection, fixture, response and theme", async ({
  page,
}) => {
  await page.goto("/");
  const material = page.getByLabel("Material", { exact: true });
  const stage = page.getByTestId("field-svg");
  await page.getByLabel("Fixture").selectOption("6");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.getByRole("radio", { name: "Magnetic" }).check();
  await page.getByRole("radio", { name: "Reduced" }).check();
  await material.selectOption("overlap");
  await expect(stage.locator("[data-colour-layer]")).toHaveAttribute(
    "mask",
    /url/,
  );
  await expect(
    stage.locator("[data-overlap] use[fill='#DFA28F']").first(),
  ).toBeVisible();
  await page.getByText("Material tuning", { exact: true }).click();
  await page.getByLabel("Compositing").selectOption("controlled");
  await expect(stage.locator("[data-underpaint]")).toHaveAttribute(
    "opacity",
    "1",
  );
  await material.selectOption("seams");
  await expect(
    page.getByRole("slider", { name: "Seam curvature" }),
  ).toBeVisible();
  await expect(
    stage.locator("[data-seams] path[d^='M']").first(),
  ).toBeVisible();
  await expect(page.getByText("6 selected")).toBeVisible();
  await expect(page.getByLabel("Fixture")).toHaveValue("6");
  await expect(page.getByRole("radio", { name: "Magnetic" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Reduced" })).toBeChecked();
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(page.locator("main")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("radio", { name: "B Procedural contours" }).check();
  await expect(stage.locator("[data-colour-layer]")).toHaveAttribute(
    "clip-path",
    /url/,
  );
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(material).toHaveValue("overlap");
  await expect(page.getByText("3 selected")).toBeVisible();
});

test("switches chromatic material during a rapid reversal and stops at rest", async ({
  page,
}) => {
  await page.goto("/?profile=1");
  const material = page.getByLabel("Material", { exact: true });
  const farah = page.getByRole("checkbox", { name: "Farah Khan" });
  const stage = page.getByTestId("field-svg");
  await material.selectOption("overlap");
  await farah.click();
  await material.selectOption("seams");
  await farah.evaluate(async (input: HTMLInputElement) => {
    for (let i = 0; i < 9; i++) {
      input.click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(farah).not.toBeChecked();
  await expect(page.getByText("3 selected")).toBeVisible();
  await expect(stage).toHaveAttribute("data-active", "false");
  const samples = () =>
    page.evaluate(
      () => performance.getEntriesByName("magnetic-field:update").length,
    );
  const stopped = await samples();
  await page.waitForTimeout(110);
  expect(await samples()).toBe(stopped);
});
test("keyboard focus, explicit and system reduced motion, and empty selection", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const stage = page.getByTestId("field-svg");
  await expect(
    page.getByRole("link", { name: "Identity study" }),
  ).toHaveAttribute("href", "/identity");
  const theme = page.getByRole("button", { name: "Dark mode" });
  for (
    let i = 0;
    i < 3 &&
    !(await theme.evaluate((button) => button === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(theme).toBeFocused();
  const aditi = page.getByRole("checkbox", { name: "Aditi Rao" });
  for (
    let i = 0;
    i < 20 &&
    !(await aditi.evaluate((input) => input === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(aditi).toBeFocused();
  await page.keyboard.press("Space");
  await expect(aditi).not.toBeChecked();
  await expect(aditi).toBeFocused();
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(stage).toHaveAttribute("data-lobes", "2");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.getByRole("radio", { name: "Reduced" }).check();
  await page.getByLabel("Fixture").selectOption("0");
  await expect(page.getByText("Select a participant to start.")).toBeVisible();
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(stage).toHaveAttribute("data-lobes", "0");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByText(/Replay · reduced motion/)).toBeVisible();
});

test("replay preserves committed names, cancels on new input and survives rapid reversals", async ({
  page,
}) => {
  await page.goto("/");
  const stage = page.getByTestId("field-svg");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByText("Replay · preview playback")).toBeVisible();
  await expect(page.getByText("3 selected")).toBeVisible();
  const farah = page.getByRole("checkbox", { name: "Farah Khan" });
  await farah.evaluate(async (input: HTMLInputElement) => {
    for (let index = 0; index < 11; index++) {
      input.click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(farah).toBeChecked();
  await expect(page.getByText("Replay · preview playback")).toHaveCount(0);
  await expect(page.getByText("4 selected")).toBeVisible();
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(stage).toHaveAttribute("data-lobes", "4");
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByText("Replay · preview playback")).toBeVisible();
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.getByText("Replay · preview playback")).toHaveCount(0);
  await expect(stage).toHaveAttribute("data-active", "false");
  await expect(stage).toHaveAttribute("data-lobes", "4");
});

test("pointer leave and cancellation clear deformation; offscreen and hidden work stops", async ({
  page,
}) => {
  await page.goto("/?profile=1");
  const stage = page.getByTestId("field-svg");
  await expect(stage).toHaveAttribute("data-lobes", "3");
  const first = stage.locator("ellipse").first();
  const baseline = await first.getAttribute("cx");
  const bounds = (await stage.boundingBox())!;
  await page.mouse.move(
    bounds.x + bounds.width * 0.49,
    bounds.y + bounds.height * 0.56,
  );
  await expect(first).not.toHaveAttribute("cx", baseline!);
  await stage.dispatchEvent("pointercancel");
  await expect(first).toHaveAttribute("cx", baseline!);
  await page.mouse.move(
    bounds.x + bounds.width * 0.49 + 3,
    bounds.y + bounds.height * 0.56,
  );
  await expect(first).not.toHaveAttribute("cx", baseline!);
  await page.mouse.move(2, 2);
  await expect(first).toHaveAttribute("cx", baseline!);
  await page
    .getByRole("checkbox", { name: "Farah Khan" })
    .evaluate((input: HTMLInputElement) => input.click());
  await expect(stage).toHaveAttribute("data-active", "true");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    performance.clearMeasures("magnetic-field:update");
  });
  await expect(stage).toHaveAttribute("data-active", "false");
  await page.waitForTimeout(110);
  expect(
    await page.evaluate(
      () => performance.getEntriesByName("magnetic-field:update").length,
    ),
  ).toBe(0);
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(stage).toHaveAttribute("data-lobes", "4");

  await page.setViewportSize({ width: 390, height: 500 });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(stage).not.toBeInViewport();
  await page
    .getByRole("checkbox", { name: "Ishan Das" })
    .evaluate((input: HTMLInputElement) => input.click());
  await expect(stage).toHaveAttribute("data-active", "false");
  await page.evaluate(() => performance.clearMeasures("magnetic-field:update"));
  await page.waitForTimeout(110);
  expect(
    await page.evaluate(
      () => performance.getEntriesByName("magnetic-field:update").length,
    ),
  ).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(stage).toBeInViewport();
  await expect(stage).toHaveAttribute("data-lobes", "5");
  await expect(stage).toHaveAttribute("data-active", "false");
});

test("touch changes selection in a narrow viewport without activating hover", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName === "firefox",
    "Playwright Firefox does not support mobile device emulation.",
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:3012/");
    await page.getByRole("checkbox", { name: "Kavya Shah" }).tap();
    await expect(page.getByText("4 selected")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const stage = page.getByTestId("field-svg");
    await expect(stage).toHaveAttribute("data-active", "false");
    await stage.dispatchEvent("pointermove", {
      pointerType: "touch",
      clientX: 205,
      clientY: 360,
    });
    await expect(stage).toHaveAttribute("data-active", "false");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
  } finally {
    await context.close();
  }
});

test("disposing the controller stops its real browser callbacks after unmount", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Controller lifecycle checked in Chromium.",
  );
  await page.goto("about:blank");
  await page.setContent(
    '<svg width="600" height="330"><defs><feColorMatrix/><g data-metaballs="" id="blobs"/><path data-contour=""/><mask id="matte"/><clipPath id="clip"/></defs><use data-mono-a=""/><use data-mono-b=""/><g data-colour-layer=""><rect data-underpaint=""/><g data-overlap=""/><g data-seams=""/></g></svg>',
  );
  await mountPrimitives(page);
  const result = await page.evaluate(async () => {
    const { mountField } = (
      window as Window & {
        FieldUnderTest?: typeof import("./primitives");
      }
    ).FieldUnderTest!;
    const svg = document.querySelector("svg")!;
    const controller = mountField(
      svg,
      [1],
      {
        entryDistance: 1,
        exitDistance: 1,
        directionalStretch: 1,
        stiffness: 110,
        damping: 20,
        mass: 1.15,
        speed: 1,
        attraction: 1,
        bridge: 0.5,
        cursor: 0.02,
        complexity: 6,
      },
      () => {},
    );
    controller.select([1, 2]);
    if (svg.dataset.active !== "true") return false;
    controller.dispose();
    svg.remove();
    svg.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerType: "mouse",
        clientX: 320,
        clientY: 170,
      }),
    );
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return (
      svg.getAttribute("data-active") === "false" &&
      svg.querySelectorAll("ellipse").length === 0
    );
  });
  expect(result).toBe(true);
});

async function mountPrimitives(page: Page) {
  const bundle = await build({
    configFile: false,
    logLevel: "silent",
    build: {
      lib: {
        entry: "verification/primitives.ts",
        name: "FieldUnderTest",
        formats: ["iife"],
      },
      write: false,
      minify: false,
    },
  });
  const outputs = Array.isArray(bundle) ? bundle : [bundle];
  const script = outputs
    .flatMap((output) => ("output" in output ? output.output : []))
    .find((item) => item.type === "chunk");
  if (!script) throw new Error("Missing field primitives test script");
  await page.addScriptTag({ content: script.code });
}

test("calibrates the alpha and contour thresholds on the same two-lobe specimen", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Checks the rasterized reference specimen in Chromium.",
  );
  await page.goto("/");
  await mountPrimitives(page);
  const result = await page.evaluate(async () => {
    const { mountRenderers, Simulation, presets } = (
      window as Window & { FieldUnderTest?: typeof import("./primitives") }
    ).FieldUnderTest!;
    const source = document.querySelector<SVGSVGElement>(
      "[data-testid=field-svg]",
    )!;
    const specimen = source.cloneNode(true) as SVGSVGElement;
    specimen.querySelector(".plot-guides")?.remove();
    specimen.querySelector(".zero-forms")?.remove();
    specimen.querySelector("[data-metaballs]")!.replaceChildren();
    specimen.setAttribute("width", "600");
    specimen.setAttribute("height", "330");
    const render = mountRenderers(specimen);
    const baseline = {
      material: "monochrome",
      opacity: 0.85,
      compositing: "translucent",
      curvature: 0.55,
    } as const;
    const sim = new Simulation([1, 2], presets.Sculptural);
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 330;
    const pixels = canvas.getContext("2d", { willReadFrequently: true })!;

    async function sample() {
      const url = URL.createObjectURL(
        new Blob([new XMLSerializer().serializeToString(specimen)], {
          type: "image/svg+xml",
        }),
      );
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
        pixels.clearRect(0, 0, 600, 330);
        pixels.drawImage(image, 0, 0);
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    async function lastConnectedGap(
      renderer: "metaballs" | "contour",
      threshold: number,
    ) {
      let connected = -1;
      for (let gap = 0; gap <= 30; gap++) {
        const [left, right] = sim.lobes;
        left.x = 300 - (120 + gap) / 2;
        right.x = 300 + (120 + gap) / 2;
        left.radius = right.radius = 60;
        left.y = right.y = 165;
        render.draw(renderer, sim.lobes, threshold, baseline);
        await sample();
        if (pixels.getImageData(300, 165, 1, 1).data[3] < 128) break;
        connected = gap;
      }
      return connected;
    }

    async function area(renderer: "metaballs" | "contour") {
      sim.snap([1, 2]);
      render.draw(renderer, sim.lobes, 0.5, baseline);
      await sample();
      const data = pixels.getImageData(0, 0, 600, 330).data;
      let covered = 0;
      for (let i = 3; i < data.length; i += 4)
        covered += Number(data[i] >= 128);
      return covered;
    }

    const a = await lastConnectedGap("metaballs", 0.5);
    const b = await lastConnectedGap("contour", 0.5);
    const high = await lastConnectedGap("metaballs", 0.7);
    const blur = specimen.querySelector("feGaussianBlur")!;
    blur.setAttribute("stdDeviation", "8");
    const narrower = await lastConnectedGap("metaballs", 0.5);
    blur.setAttribute("stdDeviation", "10");
    const areaA = await area("metaballs");
    const areaB = await area("contour");
    return { a, b, high, narrower, areaA, areaB };
  });
  console.log("Bridge calibration", result);
  expect(result.a).toBeGreaterThan(0);
  expect(Math.abs(result.a - result.b)).toBeLessThanOrEqual(4);
  expect(result.high).toBeLessThan(result.a);
  expect(result.narrower).toBeLessThan(result.a);
  expect(Math.abs(result.areaA - result.areaB) / result.areaA).toBeLessThan(
    0.08,
  );
});

test("both renderers paint distinct moving colours within their silhouette", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByLabel("Fixture").selectOption("2");
  for (const name of ["A SVG metaballs", "B Procedural contours"]) {
    await page.getByRole("radio", { name }).check();
    for (const material of ["overlap", "seams"]) {
      await page.getByLabel("Material", { exact: true }).selectOption(material);
      const { left, right, bridge, outside } = await page
        .getByTestId("field-svg")
        .evaluate(async (source) => {
          const svg = source.cloneNode(true) as SVGSVGElement;
          svg.querySelector(".plot-guides")?.remove();
          svg.querySelector(".zero-forms")?.remove();
          svg.setAttribute("width", "600");
          svg.setAttribute("height", "330");
          const url = URL.createObjectURL(
            new Blob([new XMLSerializer().serializeToString(svg)], {
              type: "image/svg+xml",
            }),
          );
          try {
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = 600;
            canvas.height = 330;
            const raster = canvas.getContext("2d")!;
            raster.drawImage(image, 0, 0);
            const sample = (x: number, y: number) =>
              Array.from(raster.getImageData(x, y, 1, 1).data);
            return {
              left: sample(249, 172),
              right: sample(351, 158),
              bridge: sample(300, 165),
              outside: sample(70, 70),
            };
          } finally {
            URL.revokeObjectURL(url);
          }
        });
      expect(bridge[3]).toBeGreaterThan(120);
      expect(outside[3]).toBe(0);
      expect(left[0] - right[0]).toBeGreaterThan(20);
      expect(right[2] - left[2]).toBeGreaterThan(18);
    }
  }
});
