import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

const PAPER_LIGHT = "rgb(246, 243, 235)";
const PAPER_DARK = "rgb(37, 38, 43)";

// Task 034e, plan D3: Light, Dark or Match device, saved on this device in
// a cookie so the server renders the right theme before first paint.
test("the theme follows the device until a choice is saved", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const page = asha.page;
  const html = page.locator("html");
  const paper = () =>
    page.evaluate(
      () => getComputedStyle(document.documentElement).backgroundColor,
    );

  // No choice yet: Match device, which follows prefers-color-scheme.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/home");
  await expect(html).toHaveAttribute("data-theme", "system");
  const theme = page.getByRole("group", { name: "Theme" });
  await expect(
    theme.getByRole("button", { name: "Match device" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(await paper()).toBe(PAPER_DARK);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await paper()).toBe(PAPER_LIGHT);

  // Choosing Dark overrides the device, and survives a reload.
  await theme.getByRole("button", { name: "Dark" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(theme.getByRole("button", { name: "Dark" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await paper()).toBe(PAPER_DARK);

  // Signed-out pages on this device keep the choice.
  await page.goto("/sign-in");
  await expect(html).toHaveAttribute("data-theme", "dark");

  // Light, by keyboard.
  await page.goto("/home");
  await theme.getByRole("button", { name: "Light" }).focus();
  await page.keyboard.press("Enter");
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await paper()).toBe(PAPER_LIGHT);
});

// AC-26. Task 034h, plan D9: Pause motion is saved like the theme and stops every
// animation, including the Home engraving's ambient breathing.
test("Pause motion stops animation and is remembered", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const page = asha.page;
  const html = page.locator("html");
  const pause = page.getByRole("button", { name: "Pause motion" });

  await page.goto("/home");
  await expect(html).toHaveAttribute("data-motion", "on");
  await expect(pause).toHaveAttribute("aria-pressed", "false");

  await pause.click();
  await expect(html).toHaveAttribute("data-motion", "paused");
  await expect(pause).toHaveAttribute("aria-pressed", "true");
  // The global rule cuts every transition to (almost) nothing.
  const duration = await pause.evaluate(
    (el) => getComputedStyle(el).transitionDuration,
  );
  expect(parseFloat(duration)).toBeLessThan(0.001);

  await page.reload();
  await expect(html).toHaveAttribute("data-motion", "paused");

  // Pressing it again resumes motion.
  await pause.click();
  await expect(html).toHaveAttribute("data-motion", "on");
  await expect(pause).toHaveAttribute("aria-pressed", "false");
});
