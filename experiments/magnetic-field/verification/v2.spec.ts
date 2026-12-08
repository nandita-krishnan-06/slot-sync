import { expect, test } from "@playwright/test";
test("tray to search, revision, history and revocation", async ({ page }) => {
  await page.goto("/v2");
  await page.getByRole("button", { name: "Find a Slot", exact: true }).click();
  const tray = page.getByRole("dialog");
  await tray.getByRole("button", { name: /Aditi Rao/ }).click();
  await tray.getByRole("link", { name: "Open Find a Slot" }).click();
  await expect(page.getByRole("heading", { name: "2 selected" })).toBeVisible();
  await page.getByRole("button", { name: /Find common time/ }).click();
  await expect(page.getByRole("status")).toContainText("12:25–13:30");
  await page.getByLabel("Minimum duration").selectOption("90");
  await expect(page.getByRole("status")).not.toContainText("13:30");
  await page.getByRole("button", { name: /Find common time/ }).click();
  await expect(page.getByRole("status")).toContainText("No match");
  await page.goBack();
  await page.getByText("Prototype controls", { exact: true }).click();
  await page
    .getByRole("combobox", { name: /^Scenario/ })
    .selectOption("revoked");
  await expect(page.getByText("Aditi Rao", { exact: false })).toHaveCount(0);
  await page.getByRole("link", { name: "Find a Slot", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Unavailable participant/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Find common time/ }).click();
  await expect(page.getByRole("status")).toContainText("Access lost");
});
test("profile, custom university, entry and explicit empty confirmation", async ({
  page,
}) => {
  await page.goto("/v2/onboarding");
  await page.getByRole("button", { name: "Skip introduction" }).click();
  await page.getByRole("button", { name: "Continue with Email" }).click();
  await page.getByRole("button", { name: /Continue/ }).click();
  await expect(page.getByLabel("Display name")).toBeVisible();
  await page.getByLabel("Display name").fill("Nila Rao");
  await page.getByLabel("Unique username").fill("nila_01");
  await page.getByRole("combobox", { name: /^University/ }).fill("Other");
  await page.getByLabel("Custom university").fill("Art University");
  await page.getByRole("button", { name: /Continue/ }).click();
  await page.getByRole("button", { name: "Skip optional details" }).click();
  await page.getByRole("button", { name: "Set up timetable" }).click();
  await page.getByRole("button", { name: "Confirm empty timetable" }).click();
  await expect(page.getByText("✓ Confirmed timetable")).toBeVisible();
  await page.getByRole("button", { name: "Add class" }).click();
  await page.getByLabel("Subject").fill("Printmaking");
  await page.getByLabel("Classroom").fill("Studio 7");
  await page.getByRole("button", { name: "Save class" }).click();
  await expect(page.getByText("○ Needs confirmation")).toBeVisible();
});
test("dark theme, discovery, reduced motion and narrow reflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/v2");
  await page.getByRole("button", { name: "Dark mode" }).click();
  for (const name of ["People", "Timetable", "Find a Slot", "Home"]) {
    await page
      .getByRole("navigation")
      .getByRole("link", { name, exact: true })
      .click();
    await expect(page.locator("h1")).toBeFocused();
    await expect(page.locator(".cg")).toHaveAttribute("data-theme", "dark");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    if (name === "People") {
      await page.getByRole("button", { name: /Discover/ }).click();
      await page.getByLabel("Exact username").fill("maya.iyer");
      await page.getByRole("button", { name: "Send friend request" }).click();
      await expect(
        page.getByRole("button", { name: "Request sent" }),
      ).toBeDisabled();
    }
  }
});
test("exact interval cuts on both axes and cutoff at 14:00", async ({
  page,
}) => {
  await page.goto("/v2");
  for (const width of [1366, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const [start, end] = await page
      .getByRole("img", { name: "Free 12:15 to 14:00", exact: true })
      .evaluate((el) => {
        const r = el.getBoundingClientRect(),
          p = el.parentElement!.getBoundingClientRect();
        return innerWidth < 741
          ? [(r.top - p.top) / p.height, (r.bottom - p.top) / p.height]
          : [(r.left - p.left) / p.width, (r.right - p.left) / p.width];
      });
    expect(start).toBeCloseTo(195 / 480, 2);
    expect(end).toBeCloseTo(300 / 480, 2);
  }
  await page.getByText("Prototype controls", { exact: true }).click();
  await page.getByRole("slider").fill("840");
  await expect(page.locator(".lead-type h2")).toHaveText("Computer Networks");
});
