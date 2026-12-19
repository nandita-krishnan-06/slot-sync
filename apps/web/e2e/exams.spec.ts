import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 029g: an exam period with its own exam list and readiness, Home's
// Today list from /me/day, and the warning before ending a semester.

/** 'YYYY-MM-DD' in Asia/Kolkata, `days` after today. */
function kolkataDate(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

test("a student adds an exam period, enters exams and confirms them", async ({
  browser,
  request,
}) => {
  const { page } = await onboardedPerson(browser, request, "Divya Menon");

  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await page.getByRole("link", { name: "Exams" }).click();
  await expect(
    page.getByRole("heading", { name: "No exams yet" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Manage exams" }).click();
  await expect(page).toHaveURL(/\/timetable\/exams$/);

  // An exam period from today for a week, as whole days.
  const add = page.getByRole("region", { name: "Add an exam period" });
  await add.getByLabel("First day").fill(kolkataDate(0));
  await add.getByLabel("Last day").fill(kolkataDate(6));
  await add.getByRole("button", { name: "Add exam period" }).click();
  await expect(page.getByTestId("notice")).toContainText("Exam period added.");
  await expect(page.getByTestId("exam-readiness")).toContainText(
    "Exams not confirmed yet",
  );

  // Two exams; a third that overlaps is refused.
  const period = page.getByTestId("exam-period");
  async function addExam(
    date: string,
    start: string,
    end: string,
    subject: string,
  ) {
    const summary = period.getByText("Add an exam", { exact: true });
    if (!(await period.getByRole("button", { name: "Add exam" }).isVisible()))
      await summary.click();
    await period.getByLabel("Exam date").fill(date);
    await period.getByLabel("Starts").fill(start);
    await period.getByLabel("Ends").fill(end);
    await period.getByLabel("Subject").fill(subject);
    await period.getByRole("button", { name: "Add exam" }).click();
  }
  // Wait for each saved exam to be listed: the notice text is the same
  // after every save, so it alone can't show that the page has reloaded.
  const listed = page.getByTestId("exams").getByRole("listitem");
  await addExam(kolkataDate(0), "00:00", "00:30", "Physics");
  await expect(page.getByTestId("notice")).toHaveText("Exams saved.");
  await expect(listed).toHaveCount(1);
  await addExam(kolkataDate(2), "10:00", "13:00", "Maths");
  await expect(listed).toHaveCount(2);
  await addExam(kolkataDate(2), "12:00", "14:00", "Chemistry");
  await expect(page.getByTestId("notice")).toContainText(
    "overlaps another exam",
  );
  await expect(listed).toHaveCount(2);

  // Home asks for the exams to be confirmed and shows today's exam.
  await page.goto("/home");
  await expect(page.getByTestId("setup-exams")).toContainText(
    "not confirmed yet",
  );
  await expect(page.getByTestId("today-exam-period")).toContainText(
    "only exams count today",
  );
  await expect(page.getByTestId("today-classes")).toContainText(
    "00:00–00:30 Exam: Physics",
  );

  // Confirming clears the prompt.
  await page.getByRole("link", { name: "Add and confirm your exams" }).click();
  await page
    .getByRole("button", { name: "Confirm my exams are complete" })
    .click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Exams confirmed as complete for this period.",
  );
  await expect(page.getByTestId("exam-readiness")).toHaveText(
    "Exams confirmed complete.",
  );
  await page.goto("/home");
  await expect(page.getByTestId("setup-exams")).toHaveCount(0);

  // Ending the semester warns about the exam period still running.
  await page.goto("/timetable?sheet=settings&confirm=end");
  await expect(page.getByTestId("end-exams-warning")).toContainText(
    "an exam period",
  );
});
