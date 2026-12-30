import { expect, type Page, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 026d: one semester, manual entry, overlap rejection, readiness that
// survives subject edits but not moves, grid and agenda, and Start next.
// Task 037d: the week board you tap, with a side sheet for one class.

async function addClass(
  page: Page,
  days: string[],
  start: string,
  end: string,
  subject: string,
  classroom = "",
) {
  const form = page.getByRole("region", { name: "Add a class" });
  for (const day of days) {
    await form.getByRole("checkbox", { name: day }).check();
  }
  await form.getByLabel("Starts").fill(start);
  await form.getByLabel("Ends").fill(end);
  await form.getByLabel("Subject").fill(subject);
  await form.getByLabel("Classroom (optional)").fill(classroom);
  await form.getByRole("button", { name: "Add class" }).click();
}

test("a student enters, confirms and edits a weekly timetable", async ({
  browser,
  request,
}) => {
  const { page } = await onboardedPerson(browser, request, "Tara Iyer");

  // Home says the timetable has not started and links to it.
  await expect(page.getByTestId("setup-timetable")).toContainText(
    "not started",
  );
  await page.getByRole("link", { name: "Add your timetable" }).click();
  await expect(page).toHaveURL(/\/timetable$/);

  // Start semester 1-1 in the default zone.
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await expect(page.getByTestId("semester-number")).toHaveText("Semester 1-1");
  await expect(page.getByText("Times are in Asia/Kolkata.")).toBeVisible();
  await expect(page.getByTestId("readiness")).toContainText("Not confirmed");

  // Add classes with the keyboard-friendly editor; one entry for two days.
  await page.getByRole("link", { name: "Edit as a list" }).click();
  await addClass(
    page,
    ["Monday", "Wednesday"],
    "10:00",
    "11:00",
    "Physics",
    "A-101",
  );
  await addClass(page, ["Monday"], "11:00", "12:00", "Maths"); // touches
  await addClass(page, ["Monday"], "10:30", "11:30", "Lab"); // overlaps two
  await expect(page.getByTestId("editor-summary")).toContainText(
    "4 classes · 2 overlaps to fix",
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("editor-error")).toContainText(
    "Nothing has been saved yet",
  );
  await page.getByTestId("editor-row").filter({ hasText: "Lab" }).click();
  await page.getByRole("button", { name: "Remove class 4" }).click();
  await expect(page.getByTestId("editor-summary")).toHaveText("3 classes");
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );
  await expect(page.getByTestId("readiness")).toContainText(
    "Confirmed complete",
  );

  // A subject-only edit keeps readiness (AC-30).
  await page.getByRole("link", { name: "Edit as a list" }).click();
  await page
    .getByTestId("editor-row")
    .filter({ hasText: "Physics" })
    .first()
    .click();
  await page.getByLabel("Subject for class 1").fill("Physics II");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("notice")).toHaveText("Timetable saved.");
  await expect(page.getByTestId("readiness")).toContainText(
    "Confirmed complete",
  );

  // Moving a class invalidates readiness until it is confirmed again.
  await page.getByRole("link", { name: "Edit as a list" }).click();
  await page.getByTestId("editor-row").filter({ hasText: "Maths" }).click();
  await page.getByLabel("Start time for class 2").fill("12:00");
  await page.getByLabel("End time for class 2").fill("13:00");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("notice")).toHaveText("Timetable saved.");
  await expect(page.getByTestId("readiness")).toContainText("Not confirmed");
  await page
    .getByRole("button", { name: "Confirm my timetable is complete" })
    .click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable confirmed as complete.",
  );

  // The week board shows each day's classes as links that say what they are.
  const grid = page.getByTestId("week-grid");
  await expect(
    grid.getByRole("list", { name: "Monday" }).getByRole("listitem"),
  ).toHaveCount(2);
  await expect(grid).toContainText("Physics II");

  // On a phone it is one day at a time.
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("navigation", { name: "Choose a day" })
    .getByRole("link", { name: "Wednesday" })
    .click();
  const agenda = page.getByTestId("day-agenda");
  await expect(
    agenda.getByRole("heading", { name: "Wednesday" }),
  ).toBeVisible();
  await expect(agenda).toContainText("10:00–11:00");
  await expect(agenda).toContainText("A-101");
  await page.setViewportSize({ width: 1280, height: 720 });

  // Home stops asking once the timetable is confirmed.
  await page.goto("/home");
  await expect(page.getByTestId("home-headline")).toBeVisible();
  await expect(page.getByTestId("setup-timetable")).toHaveCount(0);

  // Start the next semester: 1-1 ends and stays read-only.
  await page.goto("/timetable");
  await page.getByRole("link", { name: "Semester settings" }).click();
  await page
    .getByRole("dialog", { name: "Semester settings" })
    .getByRole("button", { name: "Start next semester" })
    .click();
  await expect(page.getByTestId("notice")).toContainText(
    "New semester started.",
  );
  await expect(page.getByTestId("semester-number")).toHaveText("Semester 1-2");
  await expect(page.getByTestId("readiness")).toContainText("Not confirmed");
  await page.getByRole("link", { name: "Semester settings" }).click();
  await page
    .getByTestId("past-semesters")
    .getByRole("link", { name: "Semester 1-1" })
    .click();
  await expect(page.getByTestId("readiness")).toContainText("Ended");
  await expect(page.getByRole("link", { name: "Edit as a list" })).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: "Week grid" }).click();
  await expect(page.getByTestId("week-grid")).toContainText("Physics II");
});

test("a genuinely empty timetable can be confirmed", async ({
  browser,
  request,
}) => {
  const { page } = await onboardedPerson(browser, request, "Esha Nair");
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await page.getByRole("button", { name: "Confirm I have no classes" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable confirmed as complete.",
  );
  await expect(page.getByTestId("readiness")).toContainText(
    "Confirmed complete",
  );
});

test("a student adds, changes and removes one class from the week board (Task 037d)", async ({
  browser,
  request,
}) => {
  const { page } = await onboardedPerson(browser, request, "Kabir Rao");
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");

  // "Add a class" opens a side sheet; the day is a row of chips.
  await page.getByRole("link", { name: "Add a class", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Add a class" });
  await sheet.getByLabel("Subject").fill("Chemistry");
  await sheet.getByRole("radio", { name: "Tuesday" }).check();
  await sheet.getByLabel("Starts").fill("14:00");
  await sheet.getByLabel("Ends").fill("15:30");
  await sheet.getByLabel("Classroom (optional)").fill("Lab 2");
  await sheet.getByRole("button", { name: "Add class" }).click();
  await expect(page.getByTestId("notice")).toHaveText("Class added.");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The class is a link on the board that opens it for changing.
  const grid = page.getByTestId("week-grid");
  await grid
    .getByRole("link", {
      name: "Change Chemistry, Tuesday 14:00 to 15:30, Lab 2",
    })
    .click();
  const change = page.getByRole("dialog", { name: "Change class" });
  await expect(change.getByLabel("Subject")).toHaveValue("Chemistry");
  await change.getByLabel("Subject").fill("Organic Chemistry");
  await change.getByRole("button", { name: "Save class" }).click();
  await expect(page.getByTestId("notice")).toHaveText("Class saved.");
  await expect(
    grid.getByRole("list", { name: "Tuesday" }).getByRole("listitem"),
  ).toHaveCount(1);
  await expect(grid).toContainText("Organic Chemistry");

  // Closing the sheet keeps you on the week.
  await grid.getByRole("link", { name: /^Change Organic Chemistry/ }).click();
  await page
    .getByRole("dialog", { name: "Change class" })
    .getByRole("link", { name: "Close" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/timetable$/);

  // Remove it.
  await grid.getByRole("link", { name: /^Change Organic Chemistry/ }).click();
  await page
    .getByRole("dialog", { name: "Change class" })
    .getByRole("button", { name: "Remove this class" })
    .click();
  await expect(page.getByTestId("notice")).toHaveText("Class removed.");
  await expect(grid.getByRole("listitem")).toHaveCount(0);
});
