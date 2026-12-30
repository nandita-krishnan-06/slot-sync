import path from "node:path";
import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 027d: import a timetable from pasted text and from a screenshot,
// review the flagged classes, then save. Uses a synthetic fixture image.
// Task 038c: the screenshot is read in the browser, on an isolated page
// (so with threads), and only words plus a small copy go to the server.
// AC-25 (INPUT-01, the MVP part): uncertain fields are highlighted and
// nothing is saved until the student checks them and saves.

const IMAGE = path.resolve(
  __dirname,
  "../../../services/api/tests/extraction/fixtures/images/tuning/f5_dark_app_list.png",
);

const PASTED = [
  "Monday",
  "9:00-9:50 Data Structures - LH-101",
  "Tuesday",
  "11:00-12:30 Probability (B-210)",
  "1:00-2:00 Lab",
].join("\n");

test("a student imports classes from pasted text and a screenshot", async ({
  browser,
  request,
}) => {
  const { page } = await onboardedPerson(browser, request, "Kavya Menon");
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await page.getByRole("link", { name: "Edit as a list" }).click();

  const panel = page.getByRole("region", {
    name: "Import from an image or pasted text",
  });

  // Text that is not a timetable adds nothing.
  await panel.getByLabel("Or paste your timetable").fill("See you at lunch!");
  await panel.getByRole("button", { name: "Read text" }).click();
  await expect(page.getByTestId("import-status")).toContainText(
    "couldn't recognise a timetable",
  );
  await expect(page.getByTestId("editor-summary")).toHaveText("0 classes");

  // Pasted lines become unsaved rows; the guessed pm time must be checked.
  await panel.getByLabel("Or paste your timetable").fill(PASTED);
  await panel.getByRole("button", { name: "Read text" }).click();
  await expect(page.getByTestId("import-status")).toContainText(
    "Found 3 classes. 1 needs checking",
  );
  await panel.getByRole("button", { name: "Use these classes" }).click();
  await expect(page.getByTestId("editor-summary")).toContainText(
    "3 classes · 1 imported class to check",
  );
  // The week marks the guess; opening the class explains it.
  await page.getByTestId("editor-row").filter({ hasText: "Lab" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("import-check")).toContainText(
    "The time was guessed",
  );
  await expect(dialog.getByLabel("Start time for class 3")).toHaveValue(
    "13:00",
  );
  await dialog.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("editor-error")).toContainText(
    "All look right",
  );
  // One press accepts the day's guesses (decision 127).
  await page.getByRole("button", { name: "All look right on Tuesday" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("notice")).toHaveText("Timetable saved.");
  await expect(page.getByTestId("readiness")).toContainText("Not confirmed");

  // A screenshot replaces the week; confirming stays a separate choice.
  await page.getByRole("link", { name: "Edit as a list" }).click();
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);

  // Cancelling stops the reader and adds nothing.
  await panel.getByLabel(/Photo or screenshot/).setInputFiles(IMAGE);
  await panel.getByRole("button", { name: "Read image" }).click();
  await expect(page.getByTestId("reading-show")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("reading-show")).toHaveCount(0);
  await expect(page.getByTestId("editor-summary")).toHaveText("3 classes");

  const sent = page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith("/extract-words"),
    { timeout: 120_000 },
  );
  await panel.getByRole("button", { name: "Read image" }).click();
  const body = (await sent).postDataJSON();
  expect(body.words.length).toBeGreaterThan(10);
  expect(body.width).toBe(1080);
  await expect(page.getByTestId("import-status")).toContainText(
    "Found 5 classes",
    { timeout: 120_000 },
  );
  await panel.getByRole("button", { name: "Replace my week" }).click();
  await expect(page.getByTestId("editor-summary")).toHaveText("5 classes");
  await page
    .getByTestId("editor-row")
    .filter({ hasText: "Electronics Lab" })
    .click();
  await expect(page.getByLabel("Subject for class 4")).toHaveValue(
    "Electronics Lab",
  );
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );
  await expect(page.getByTestId("week-grid")).toContainText(
    "Probability & Statistics",
  );
});
