import { expect, test, type Page } from "@playwright/test";
import { onboardedPerson, openAccountMenu, signOut } from "./helpers";

const DESTINATIONS = ["Home", "Timetable", "Find a Slot", "People"];

async function primaryLinks(page: Page) {
  return page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link")
    .allTextContents();
}

// AC-26, navigation part: desktop sidebar and phone bottom bar, current
// page marked, every destination reachable by keyboard.
test("primary navigation on desktop, by keyboard (NAV-01, Task 033c)", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const page = asha.page;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/home");

  expect(await primaryLinks(page)).toEqual(DESTINATIONS);
  const main = page.getByRole("navigation", { name: "Main" });
  await expect(main.getByRole("link", { name: "Home" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // A sidebar on wide screens: to the left of the content, full height.
  const box = await main.boundingBox();
  expect(box && box.x).toBe(0);
  expect(box && box.height).toBeGreaterThan(400);

  // The first Tab reaches the skip link, which moves focus to the content.
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#content")).toBeFocused();

  // Every destination is reachable with the keyboard alone.
  for (const [label, url] of [
    ["Timetable", /\/timetable$/],
    ["Find a Slot", /\/find/],
    ["People", /\/people$/],
    ["Home", /\/home$/],
  ] as const) {
    await main.getByRole("link", { name: label }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(url);
    await expect(main.getByRole("link", { name: label })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }

  // People holds Friends, Groups and Requests; Groups stays under People.
  await page.goto("/groups");
  await expect(main.getByRole("link", { name: "People" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const tabs = page.getByRole("navigation", { name: "People" });
  expect(await tabs.getByRole("link").allTextContents()).toEqual([
    "Friends",
    "Groups",
    "Requests",
  ]);
  await expect(tabs.getByRole("link", { name: "Groups" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Secondary destinations sit in the account menu (Task 037a, plan D8),
  // which closes once a link is followed.
  const account = await openAccountMenu(page);
  await account.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/privacy$/);
  await expect(account.getByRole("link", { name: "Profile" })).toBeHidden();
  await openAccountMenu(page);
  await account.getByRole("link", { name: "Profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(main.getByRole("link", { name: "Home" })).not.toHaveAttribute(
    "aria-current",
  );
  await account.getByRole("link", { name: /^Notifications/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
});

test("bottom navigation on a phone, and none before sign-in", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const page = asha.page;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/timetable");

  const main = page.getByRole("navigation", { name: "Main" });
  expect(await primaryLinks(page)).toEqual(DESTINATIONS);
  // A bar along the bottom of the screen, all four in one row.
  const box = await main.boundingBox();
  expect(box && Math.round(box.y + box.height)).toBe(844);
  expect(box && box.width).toBe(390);
  await expect(main.getByRole("link", { name: "Timetable" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // Targets are at least 44 px tall on touch screens.
  for (const label of DESTINATIONS) {
    const link = await main.getByRole("link", { name: label }).boundingBox();
    expect(link && link.height).toBeGreaterThanOrEqual(44);
  }
  // Signing out leaves no navigation on the public pages.
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
});
