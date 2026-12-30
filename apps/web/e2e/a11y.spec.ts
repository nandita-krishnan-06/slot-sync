import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// AC-26. Task 034i, plan D10: automated accessibility checks with axe-core on the
// main pages, in both themes. Serious and critical violations of WCAG 2.2
// A and AA fail the test. Manual keyboard and screen reader checks remain
// milestone 18 work: axe finds roughly a third of real problems.

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const THEMES = ["light", "dark"] as const;

async function audit(page: Page, path: string) {
  // Check settled pages: with reduced motion every entrance animation ends
  // at once, so contrast isn't measured halfway through a fade.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => ({
      path,
      rule: v.id,
      impact: v.impact,
      help: v.help,
      targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    }));
  return blocking;
}

async function chooseTheme(page: Page, theme: string) {
  await page.context().addCookies([
    {
      name: "slotsync-theme",
      value: theme,
      url: new URL(page.url() || "http://localhost:3000").origin,
    },
  ]);
}

test("signed-out pages pass axe in both themes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/sign-in");
  const problems = [];
  for (const theme of THEMES) {
    await chooseTheme(page, theme);
    for (const path of ["/sign-in", "/sign-up", "/forgot-password"]) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      problems.push(...(await audit(page, `${theme} ${path}`)));
    }
  }
  expect(problems).toEqual([]);
});

test("signed-in pages pass axe in both themes", async ({
  browser,
  request,
}) => {
  test.setTimeout(180_000);
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  await befriend(asha, ravi);

  // A confirmed (empty) timetable, so Home draws the Time Canvas with
  // free time and Find has something to search.
  const page = asha.page;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await page.getByRole("link", { name: "Edit as a list" }).click();
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );

  const paths = [
    "/home",
    "/timetable",
    "/timetable/exams",
    "/timetable/busy",
    `/find?run=1&me=1&range=next_7_days&with=${ravi.username}`,
    "/people",
    `/people/${ravi.username}`,
    "/groups",
    "/notifications",
    "/profile",
    "/profile?sheet=edit",
    "/profile?sheet=photo",
    "/settings",
    "/settings?sheet=motion",
    "/settings/privacy",
    "/settings/notifications",
    "/settings/account",
  ];
  const problems = [];
  for (const theme of THEMES) {
    await chooseTheme(page, theme);
    for (const path of paths) {
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      problems.push(...(await audit(page, `${theme} ${path}`)));
    }
  }
  expect(problems).toEqual([]);
});
