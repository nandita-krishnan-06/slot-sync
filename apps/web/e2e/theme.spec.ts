import { expect, test } from "@playwright/test";
import { onboardedPerson, openAccountMenu } from "./helpers";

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
  // Motion allowed, so the switch to Dark spills in like ink first.
  await page.emulateMedia({
    colorScheme: "dark",
    reducedMotion: "no-preference",
  });
  await page.goto("/home");
  await expect(html).toHaveAttribute("data-theme", "system");
  // Theme lives in the account menu since Task 037a (plan D8).
  const account = await openAccountMenu(page);
  const theme = account.getByRole("group", { name: "Theme" });
  await expect(
    theme.getByRole("button", { name: "Match device" }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(await paper()).toBe(PAPER_DARK);
  await page.emulateMedia({ colorScheme: "light" });
  expect(await paper()).toBe(PAPER_LIGHT);

  // Choosing Dark overrides the device, and survives a reload. The page
  // turns dark at once; the choice is saved once the ink has spilled.
  const saved = page.waitForRequest((r) => r.method() === "POST");
  await theme.getByRole("button", { name: "Dark" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(theme.getByRole("button", { name: "Dark" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await (await saved).response();
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await paper()).toBe(PAPER_DARK);

  // Signed-out pages on this device keep the choice.
  await page.goto("/sign-in");
  await expect(html).toHaveAttribute("data-theme", "dark");

  // Light, by keyboard.
  await page.goto("/home");
  await openAccountMenu(page);
  await theme.getByRole("button", { name: "Light" }).focus();
  await page.keyboard.press("Enter");
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await paper()).toBe(PAPER_LIGHT);
});

// AC-26. Task 034h, then Task 037a plan D4: the Motion setting is saved like
// the theme. Off stops every animation; Match device follows the device;
// On keeps things moving even when the device asks for reduced motion.
test("the Motion setting is remembered and can override the device", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const page = asha.page;
  const html = page.locator("html");
  const transition = () =>
    page.getByRole("button", { name: "Account menu" }).evaluate((el) =>
      // The initials inside grow a little on hover, with the snap spring.
      parseFloat(getComputedStyle(el.firstElementChild!).transitionDuration),
    );

  // The device asks for reduced motion and nothing is chosen yet.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/home");
  await expect(html).toHaveAttribute("data-motion", "system");
  const account = await openAccountMenu(page);
  const motion = account.getByRole("group", { name: "Motion" });
  await expect(
    motion.getByRole("button", { name: "Match device" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    motion.getByText("Your device asks for less motion"),
  ).toBeVisible();
  // The global rule cuts every transition to (almost) nothing.
  expect(await transition()).toBeLessThan(0.001);

  // On overrides the device, and survives a reload.
  await motion.getByRole("button", { name: "On" }).click();
  await expect(html).toHaveAttribute("data-motion", "on");
  await expect(
    motion.getByText("Your device asks for less motion"),
  ).toBeHidden();
  expect(await transition()).toBeGreaterThan(0.1);
  await page.reload();
  await expect(html).toHaveAttribute("data-motion", "on");

  // Off stops it again even on a device that allows motion.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openAccountMenu(page);
  await motion.getByRole("button", { name: "Off" }).click();
  await expect(html).toHaveAttribute("data-motion", "off");
  expect(await transition()).toBeLessThan(0.001);
  await page.reload();
  await expect(html).toHaveAttribute("data-motion", "off");
  await expect(page.getByTestId("ambient")).toHaveAttribute(
    "data-ambient",
    "stopped",
  );
});
