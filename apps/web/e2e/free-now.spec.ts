import { expect, test } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// Task 031d: Free Right Now on Home with real accounts. A friend with a
// confirmed empty timetable is known free; a friend with no timetable is
// counted but never listed (NOW-01, plan D3). Refresh timing, stale data
// and access loss are covered by Vitest with fake timers (AC-21).

test("Home lists friends who are known free right now", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  const meera = await onboardedPerson(browser, request, "Meera Das");

  const section = asha.page.getByRole("region", { name: "Free right now" });
  await asha.page.goto("/home");
  await expect(section).toContainText(
    "Add friends to see who's free right now.",
  );
  await expect(
    section.getByRole("link", { name: "Find friends in People" }),
  ).toBeVisible();

  // Ravi confirms an empty timetable: free for the whole look-ahead.
  await ravi.page.goto("/timetable");
  await ravi.page.getByRole("button", { name: "Start semester" }).click();
  await expect(ravi.page.getByTestId("notice")).toContainText(
    "Semester started.",
  );
  await ravi.page.getByRole("link", { name: "Edit classes" }).click();
  await ravi.page
    .getByRole("button", { name: "Save and confirm complete" })
    .click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );

  await befriend(asha, ravi);
  await befriend(asha, meera); // no timetable: Unknown

  await asha.page.goto("/home");
  await expect(section.getByTestId("free-now-summary")).toHaveText(
    "1 friend is free right now.",
  );
  await expect(section.getByRole("link", { name: "Ravi Kumar" })).toBeVisible();
  await expect(section).toContainText("Free for at least the next 7 days");
  await expect(section).not.toContainText("Meera Das");
  await expect(section).toContainText(
    /Based on timetables, checked at \d\d:\d\d/,
  );
});
