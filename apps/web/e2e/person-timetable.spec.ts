import { expect, test } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// Task 026e: a friend sees the timetable at the level privacy allows, and a
// downgrade to availability only removes subjects on the next load (AC-32).
test("a friend's timetable follows the owner's privacy setting", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  const stranger = await onboardedPerson(browser, request, "Sam Stranger");

  // Asha enters and confirms one class.
  await asha.page.goto("/timetable");
  await asha.page.getByRole("button", { name: "Start semester" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    "Semester started.",
  );
  await asha.page.getByRole("link", { name: "Edit as a list" }).click();
  const form = asha.page.getByRole("region", { name: "Add a class" });
  await form.getByRole("checkbox", { name: "Monday" }).check();
  await form.getByLabel("Starts").fill("10:00");
  await form.getByLabel("Ends").fill("11:00");
  await form.getByLabel("Subject").fill("Organic chemistry");
  await form.getByLabel("Classroom (optional)").fill("Lab 4");
  await form.getByRole("button", { name: "Add class" }).click();
  await asha.page
    .getByRole("button", { name: "Save and confirm complete" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );

  // Someone with no relationship sees no timetable.
  await stranger.page.goto(`/people/${asha.username}`);
  await expect(
    stranger.page.getByText("once you are friends or share a group"),
  ).toBeVisible();
  await expect(stranger.page.getByText("Organic chemistry")).toHaveCount(0);

  // A friend sees the full timetable by default.
  await befriend(asha, ravi);
  await ravi.page.goto(`/people/${asha.username}?view=agenda&day=1`);
  const section = ravi.page.getByTestId("person-timetable");
  await expect(section).toContainText("Semester 1-1");
  await expect(section).toContainText("Organic chemistry");
  await expect(section).toContainText("Lab 4");
  await expect(section).toContainText("This is not a free-time check.");
  await expect(ravi.page.getByTestId("person-readiness")).toContainText(
    "Confirmed complete",
  );

  // Asha downgrades her default to availability only.
  await asha.page.goto("/settings/privacy");
  await asha.page
    .getByLabel(/Availability only/)
    .first()
    .check();
  await asha.page.getByRole("button", { name: "Save default" }).click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Your default has been saved.",
  );

  // On reload Ravi sees when Asha is busy, but not what or where.
  await ravi.page.reload();
  await expect(section).toContainText("10:00–11:00");
  await expect(section).toContainText("Busy");
  await expect(section).not.toContainText("Organic chemistry");
  await expect(section).not.toContainText("Lab 4");
  await expect(section).not.toContainText("Semester 1-1");
});
