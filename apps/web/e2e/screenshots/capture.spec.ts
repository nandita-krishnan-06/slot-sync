import { test, type Page } from "@playwright/test";
import { befriend, onboardedPerson, signUpAndConfirm } from "../helpers";

/**
 * Screenshots for design review (Task 034i, plan D11). Not a test: it
 * gates nothing and runs only through `npm run screenshots`, which uses
 * playwright.screenshots.config.ts. Like the browser tests it needs the
 * local stack running, and it creates throwaway e2e accounts.
 *
 *   npm run screenshots
 *   SHOTS=out PATHS=/home,@find THEMES=dark WIDTHS=390 npm run screenshots
 *
 * PATHS takes signed-in paths plus @find (a search with both friends),
 * @friend (a friend's page) and @group (a new group). PUBLIC takes
 * signed-out paths. Each picture is <path>-<theme>-<width>.png in SHOTS.
 */

const list = (value: string | undefined, fallback: string) =>
  (value ?? fallback).split(",").filter(Boolean);
const OUT = process.env.SHOTS ?? "screenshots";
const PATHS = list(
  process.env.PATHS,
  "/home,/timetable,@find,/people,@friend,@group,/notifications,/profile,/settings/privacy",
);
const PUBLIC = list(process.env.PUBLIC, "/sign-in,/sign-up");
const THEMES = list(process.env.THEMES, "light,dark");
const WIDTHS = list(process.env.WIDTHS, "1280,768,390").map(Number);
const fileName = (path: string) =>
  path.replace(/^[/@]/, "").replace(/[/?#=&]/g, "_") || "root";

type Class = [days: string[], start: string, end: string, subject: string];

async function confirmTimetable(page: Page, classes: Class[]) {
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await page.getByTestId("semester-number").waitFor();
  await page.getByRole("link", { name: "Edit as a list" }).click();
  const form = page.getByRole("region", { name: "Add a class" });
  for (const [days, start, end, subject] of classes) {
    for (const day of days)
      await form.getByRole("checkbox", { name: day }).check();
    await form.getByLabel("Starts").fill(start);
    await form.getByLabel("Ends").fill(end);
    await form.getByLabel("Subject").fill(subject);
    await form.getByRole("button", { name: "Add class" }).click();
  }
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await page.getByTestId("notice").waitFor();
}

test("capture", async ({ browser, request, baseURL }) => {
  test.setTimeout(600_000);
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long" }).format();
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const rohan = await onboardedPerson(browser, request, "Rohan Iyer");
  const meera = await onboardedPerson(browser, request, "Meera Das");
  await befriend(asha, rohan);
  await befriend(asha, meera);
  await confirmTimetable(asha.page, [
    [[today], "09:00", "10:00", "Physics"],
    [[today], "11:00", "12:30", "Linear algebra"],
    [[today], "17:30", "18:30", "Economics"],
  ]);
  await confirmTimetable(rohan.page, [
    [[today], "10:00", "11:00", "Chemistry"],
  ]);
  await confirmTimetable(meera.page, []);
  // Free Right Now counts from the first whole minute after a semester
  // starts (decision 082), so friends appear free a minute later.
  await asha.page.waitForTimeout(65_000);

  let groupPath = "/groups";
  if (PATHS.includes("@group")) {
    await asha.page.goto("/groups");
    await asha.page.getByLabel("Group name").fill("Physics lab");
    await asha.page.getByRole("button", { name: "Create" }).click();
    await asha.page
      .getByRole("heading", { level: 1, name: "Physics lab" })
      .waitFor();
    groupPath = new URL(asha.page.url()).pathname;
  }
  const resolve = (path: string) =>
    ({
      "@group": groupPath,
      "@friend": `/people/${rohan.username}`,
      "@find": `/find?run=1&me=1&range=next_7_days&with=${rohan.username}&with=${meera.username}`,
    })[path] ?? path;

  const visitor = await (await browser.newContext()).newPage();
  if (PUBLIC.length) {
    await visitor.goto("/sign-up");
    await signUpAndConfirm(visitor, request);
    await visitor.context().clearCookies();
  }

  for (const theme of THEMES) {
    for (const page of [asha.page, visitor]) {
      await page
        .context()
        .addCookies([{ name: "slotsync-theme", value: theme, url: baseURL }]);
      // Settled pictures: entrance animations end at once.
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
    for (const width of WIDTHS) {
      const size = { width, height: width > 800 ? 900 : 844 };
      await asha.page.setViewportSize(size);
      for (const path of PATHS) {
        await asha.page.goto(resolve(path));
        await asha.page.screenshot({
          path: `${OUT}/${fileName(path)}-${theme}-${width}.png`,
          fullPage: true,
        });
      }
      await visitor.setViewportSize(size);
      for (const path of PUBLIC) {
        await visitor.goto(path);
        await visitor.screenshot({
          path: `${OUT}/public-${fileName(path)}-${theme}-${width}.png`,
          fullPage: true,
        });
      }
    }
  }
});
