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
