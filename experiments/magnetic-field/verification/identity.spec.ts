import { expect, test } from "@playwright/test";

test("identity compares three local pairings with real width and optical axes", async ({
  page,
}) => {
  await page.goto("/identity");
  const faces = [
    {
      option: "Fraunces / Manrope",
      display: "Lab Fraunces",
      ui: "Lab Manrope",
    },
    {
      option: "Bodoni Moda / Archivo",
      display: "Lab Bodoni",
      ui: "Lab Archivo",
    },
    {
      option: "Abril Fatface / Anybody",
      display: "Lab Abril",
      ui: "Lab Anybody",
    },
  ];
  for (const { option, display, ui } of faces) {
    await page.getByLabel("Pairing").selectOption({ label: option });
    const loaded = await page.evaluate(
      async ({ display, ui }) => {
        const displayFaces = await document.fonts.load(
          '400 32px "' + display + '"',
          "SlotSync",
        );
        const uiFaces = await document.fonts.load(
          '400 14px "' + ui + '"',
          "Aditi Rao · Room B-204 12:00–14:00",
        );
        return (
          displayFaces.length > 0 &&
          uiFaces.length > 0 &&
          [...displayFaces, ...uiFaces].every(
            (font) => font.status === "loaded",
          )
        );
      },
      { display, ui },
    );
    expect(loaded).toBe(true);
  }
  await page.getByText("Type adjustments", { exact: true }).click();
  const slider = page.getByRole("slider", { name: "Interface width" });
  const width = () =>
    page.getByTestId("clock-specimen").evaluate((sample) => {
      const text = document.createRange();
      text.selectNodeContents(sample);
      return text.getBoundingClientRect().width;
    });
  await slider.press("Home");
  const narrow = await width();
  await slider.press("End");
  expect(await width()).toBeGreaterThan(narrow + 8);
  await page
    .getByLabel("Pairing")
    .selectOption({ label: "Fraunces / Manrope" });
  const optical = page.getByRole("slider", { name: "Optical size" });
  const word = page.getByTestId("type-word");
  const textWidth = () =>
    word.evaluate((sample) => {
      const range = document.createRange();
      range.selectNodeContents(sample);
      return range.getBoundingClientRect().width;
    });
  await optical.press("Home");
  const small = await textWidth();
  await optical.press("End");
  expect(Math.abs((await textWidth()) - small)).toBeGreaterThan(2);
  await expect(page.getByTestId("clock-specimen")).toHaveCSS(
    "font-variant-numeric",
    /tabular-nums/,
  );
  await page.getByRole("button", { name: "Lowercase" }).click();
  await expect(word).toHaveText("slotsync");
  await page.getByRole("button", { name: "Duration view" }).click();
  await expect(page.getByTestId("clock-specimen")).toHaveText(
    "120 minutes free",
  );
});

test("identity has keyboard navigation, small symbols and 320 px reflow in both themes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("link", { name: "Identity study" }).click();
  await expect(
    page.getByRole("heading", { name: "Identity study" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Magnetic Field" }),
  ).toHaveAttribute("href", "/");
  const theme = page.getByRole("button", { name: "Dark mode" });
  for (
    let i = 0;
    i < 3 &&
    !(await theme.evaluate((button) => button === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(theme).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("main")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Monochrome", exact: true }).click();
  for (const name of ["Bridge", "Aperture", "Counterform"]) {
    const mark = page.getByRole("img", { name: name + " at 16 pixels" });
    await expect(mark).toHaveAttribute("width", "16");
    await expect(mark).toBeVisible();
  }
  for (const pair of [
    "Fraunces / Manrope",
    "Bodoni Moda / Archivo",
    "Abril Fatface / Anybody",
  ]) {
    await page.getByLabel("Pairing").selectOption({ label: pair });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator("main")).toHaveAttribute("data-theme", "light");
});

test("the specimen remains readable with local font requests blocked", async ({
  page,
}) => {
  await page.route("**/fonts/*.woff2", (route) => route.abort());
  await page.goto("/identity");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.getByTestId("type-word")).toBeVisible();
  await expect(page.getByTestId("clock-specimen")).toBeVisible();
  const errors = await page.evaluate(
    () => [...document.fonts].filter((face) => face.status === "error").length,
  );
  expect(errors).toBeGreaterThan(0);
});
