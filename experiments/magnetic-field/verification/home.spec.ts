import { expect, test, type Page } from "@playwright/test";

async function inspector(page: Page) {
  await page.getByText("Prototype controls", { exact: true }).click();
  return page.getByLabel("Scenario", { exact: true });
}

test("desktop and mobile put intervals at their exact endpoints", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1320, height: 960 });
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: "1h 35m" })).toBeVisible();
  const measure = (kind: "horizontal" | "vertical") =>
    page
      .getByTestId(kind + "-canvas")
      .locator(".tc-current-gap")
      .evaluate((interval, vertical) => {
        const box = interval.getBoundingClientRect();
        const track = interval.parentElement!.getBoundingClientRect();
        return vertical
          ? [(box.top - track.top) / track.height, box.height / track.height]
          : [(box.left - track.left) / track.width, box.width / track.width];
      }, kind === "vertical");
  for (const kind of ["horizontal", "vertical"] as const) {
    if (kind === "vertical")
      await page.setViewportSize({ width: 390, height: 844 });
    const [start, length] = await measure(kind);
    expect(start).toBeCloseTo(195 / 480, 2);
    expect(length).toBeCloseTo(105 / 480, 2);
  }
  await page.getByRole("radio", { name: "From now" }).press("Space");
  const [start, length] = await measure("vertical");
  expect(start).toBeCloseTo(0, 2);
  expect(length).toBeCloseTo(95 / 275, 2);
});

test("fixture scenarios distinguish readiness, coverage, busy, unknown and stale", async ({
  page,
}) => {
  await page.goto("/home");
  const scenario = await inspector(page);
  await expect(scenario.locator("option")).toHaveCount(10);
  await scenario.selectOption("inClass");
  await expect(
    page.getByRole("heading", { name: "Interaction Design" }),
  ).toBeVisible();
  await expect(page.getByText(/Next free at 12:15/)).toBeVisible();
  await scenario.selectOption("unconfirmed");
  await expect(
    page.getByRole("heading", { name: "Finish your timetable" }),
  ).toBeVisible();
  await scenario.selectOption("confirmedEmpty");
  await expect(page.getByText("No classes today.")).toBeAttached();
  await expect(page.getByText(/Confirmed free until 15:45/)).toBeVisible();
  await scenario.selectOption("noFriends");
  await expect(page.getByText(/Add a mutual friend/)).toBeVisible();
  await scenario.selectOption("noFreeFriends");
  await expect(page.getByText("Busy now", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Availability unknown", { exact: true }),
  ).toBeVisible();
  await scenario.selectOption("mixed");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(scenario).toHaveValue("mixed");
  await expect(
    page.getByRole("button", { name: "Select Aditi Rao" }),
  ).toBeVisible();
  await expect(
    page.getByText("Availability unknown", { exact: true }),
  ).toBeVisible();
  await scenario.selectOption("coverageEnding");
  await expect(page.getByText(/Confirmed free until 13:08/)).toBeVisible();
  const clock = page.getByLabel("Synthetic clock");
  await clock.fill("13:08");
  await expect(
    page.getByRole("heading", { name: "Coverage ended" }),
  ).toBeVisible();
  await clock.fill("13:10");
  await expect(
    page.getByText("Availability unknown", { exact: true }),
  ).toBeVisible();
  await scenario.selectOption("stale");
  await expect(page.getByText("Stale · was free until 13:30")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Select Aditi Rao" }),
  ).toHaveCount(0);
  await clock.fill("13:30");
  await expect(page.getByText("Stale · was free until 13:30")).toHaveCount(0);
  await scenario.selectOption("complete");
  await scenario.selectOption("stale");
  await page.getByRole("button", { name: "Retry refresh" }).click();
  await expect(
    page.getByRole("button", { name: "Select Aditi Rao" }),
  ).toBeVisible();
});

test("revocation clears window and member details while preserving selection intent", async ({
  page,
}) => {
  await page.goto("/home");
  await page.getByRole("button", { name: "Select Aditi Rao" }).click();
  const scenario = await inspector(page);
  await scenario.selectOption("stale");
  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>(".tc-notice button")!.click();
    const input = document.querySelector<HTMLSelectElement>(
      ".tc-fixture-controls select",
    )!;
    input.value = "revoked";
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(
    page.getByText("A friend’s availability access was removed."),
  ).toBeVisible();
  await expect(page.getByText("Aditi Rao", { exact: true })).toHaveCount(0);
  await page.locator(".tc-hero-button").click();
  const tray = page.getByRole("dialog");
  await expect(tray.getByText("2 selected")).toBeVisible();
  await expect(
    tray.getByRole("button", { name: "Remove unavailable participant" }),
  ).toBeVisible();
  await tray.getByRole("button", { name: "Prepare search" }).click();
  await expect(
    tray
      .getByRole("status")
      .filter({ hasText: "Remove the unavailable selection" }),
  ).toBeVisible();
  await tray
    .getByRole("button", { name: "Remove unavailable participant" })
    .click();
  await tray.getByRole("button", { name: "Prepare search" }).click();
  await expect(
    tray.getByText(/Selection ready for a 30 min search/),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tc-hero-button")).toBeFocused();
});

test("tray follows rapid changes, theme preserves selection and reduced motion is live", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/home");
  const skip = page.getByRole("link", { name: "Skip to Time Canvas" });
  await skip.press("Shift");
  await expect(
    page.getByRole("link", { name: "Skip to Time Canvas" }),
  ).toBeFocused();
  await expect(
    page.getByRole("link", { name: "Skip to Time Canvas" }),
  ).toHaveCSS("outline-style", "solid");
  await skip.press("Enter");
  await expect(page).toHaveURL(/#tc-main$/);
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav).toHaveCSS("position", "fixed");
  for (const item of await nav.locator("a,button").all()) {
    const box = (await item.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Select Farah Khan" }).press("Space");
  await page.getByRole("button", { name: "Dark mode" }).press("Space");
  await expect(page.locator(".tc")).toHaveAttribute("data-theme", "dark");
  await expect(
    page.getByRole("button", { name: "Remove Farah Khan" }),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  expect(overflow).toBe(0);
  await page.locator(".tc-hero-button").press("Enter");
  const tray = page.getByRole("dialog");
  const field = tray.getByTestId("field-svg");
  const person = tray.getByRole("button", { name: "Aditi Rao" });
  await person.press("Space");
  await expect(person).toHaveAttribute("aria-pressed", "true");
  await person.evaluate(async (button) => {
    for (let i = 0; i < 6; i++) {
      (button as HTMLButtonElement).click();
      await new Promise(requestAnimationFrame);
    }
  });
  await expect(tray.getByText("3 selected")).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(field).toHaveAttribute("data-active", "false");
  await person.press("Space");
  await expect(field).toHaveAttribute("data-lobes", "2");
  await expect(tray.getByText("2 selected")).toBeVisible();
  await expect(tray).toHaveCSS("animation-duration", "0s");
  await page.keyboard.press("Escape");
  await expect(field).toHaveCount(0);
});

test("touch opens functional prototype entry surfaces", async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName === "firefox",
    "Firefox Playwright does not emulate mobile.",
  );
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto("http://127.0.0.1:3012/home");
    const dialog = page.getByRole("dialog");
    await page.getByRole("button", { name: "Notifications" }).tap();
    await dialog.getByRole("button", { name: "Mark as read" }).tap();
    await expect(dialog.getByText("Marked as read")).toBeVisible();
    await dialog.getByRole("button", { name: "Close panel" }).tap();
    await page.getByRole("button", { name: "People", exact: true }).tap();
    await dialog.getByRole("tab", { name: "Groups" }).tap();
    await dialog.getByRole("button", { name: /Design Studio/ }).tap();
    await dialog.getByRole("button", { name: /Select group members/ }).tap();
    await expect(dialog.getByText("4 selected")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("timeline labels and focus keep readable colour contrast in both themes", async ({
  page,
}) => {
  await page.goto("/home");
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page.getByRole("button", { name: "Dark mode" }).press("Space");
    await expect(page.locator(".tc")).toHaveAttribute("data-theme", theme);
    const ratios = await page.locator(".tc").evaluate((home) => {
      const styles = getComputedStyle(home);
      const luminance = (token: string) => {
        const hex = styles
          .getPropertyValue("--tc-" + token)
          .trim()
          .slice(1);
        return [0.2126, 0.7152, 0.0722].reduce((total, weight, channel) => {
          const value =
            parseInt(hex.slice(channel * 2, channel * 2 + 2), 16) / 255;
          return (
            total +
            weight *
              (value <= 0.04045
                ? value / 12.92
                : ((value + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
      };
      const ratio = (a: string, b: string) => {
        const first = luminance(a) + 0.05;
        const second = luminance(b) + 0.05;
        return Math.max(first, second) / Math.min(first, second);
      };
      return {
        text: Math.min(
          ratio("ink", "paper"),
          ratio("quiet", "paper"),
          ratio("accent-ink", "class"),
          ratio("accent-ink", "free"),
          ratio("accent-ink", "blue"),
          ratio("accent-ink", "sage"),
          ratio("accent-ink", "violet"),
        ),
        focus: Math.min(ratio("focus", "paper"), ratio("focus", "stock")),
      };
    });
    expect(ratios.text).toBeGreaterThanOrEqual(4.5);
    expect(ratios.focus).toBeGreaterThanOrEqual(3);
  }
});
