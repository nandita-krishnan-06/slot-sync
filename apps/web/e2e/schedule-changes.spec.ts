import { expect, test } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// Task 029f: a cancelled class on one date, a holiday, and private
// commitments whose details a friend never sees.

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

/** The first date after today, in Kolkata, with ISO weekday `weekday`. */
function nextWeekday(weekday: number): string {
  for (let days = 1; days <= 7; days += 1) {
    const day = kolkataDate(days);
    const iso = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
    if (iso === weekday) return day;
  }
  throw new Error("unreachable");
}

test("a student cancels a class, adds a holiday and keeps commitments private", async ({
  browser,
  request,
}) => {
  const owner = await onboardedPerson(browser, request, "Meera Nair");
  const friend = await onboardedPerson(browser, request, "Kabir Shah");
  const { page } = owner;

  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await page.getByRole("link", { name: "Edit classes" }).click();
  const form = page.getByRole("region", { name: "Add a class" });
  await form.getByRole("checkbox", { name: "Monday" }).check();
  await form.getByLabel("Starts").fill("09:00");
  await form.getByLabel("Ends").fill("10:00");
  await form.getByLabel("Subject").fill("Physics");
  await form.getByRole("button", { name: "Add class" }).click();
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("readiness")).toContainText(
    "Confirmed complete",
  );

  // A date on the wrong weekday is refused with an explanation.
  const changes = page.getByRole("region", { name: "Changes to your week" });
  await changes.getByLabel("Class").selectOption({ index: 0 });
  await changes.getByLabel("Date").fill(nextWeekday(2));
  await changes.getByRole("button", { name: "Mark as not happening" }).click();
  await expect(page.getByTestId("notice")).toContainText(
    "doesn't meet on the date you chose",
  );

  // Cancelling next Monday keeps the weekly timetable and its readiness.
  const monday = nextWeekday(1);
  await changes.getByLabel("Date").fill(monday);
  await changes.getByRole("button", { name: "Mark as not happening" }).click();
  await expect(page.getByTestId("notice")).toContainText(
    "Class marked as not happening",
  );
  await expect(page.getByTestId("cancellations")).toContainText("Physics");
  await expect(page.getByTestId("readiness")).toContainText(
    "Confirmed complete",
  );
  await page.getByRole("button", { name: /^Restore class on / }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Class restored for that date.",
  );
  await expect(page.getByText("No cancelled classes.")).toBeVisible();

  // A two-day holiday with a label only the owner sees.
  await changes.getByLabel("First day").fill(kolkataDate(10));
  await changes.getByLabel("Last day (optional)").fill(kolkataDate(11));
  await changes.getByLabel("Label (optional)").fill("Diwali break");
  await changes.getByRole("button", { name: "Add holiday" }).click();
  await expect(page.getByTestId("holidays")).toContainText("Diwali break");

  // A private commitment, then an edit.
  await changes.getByRole("link", { name: "Private commitments" }).click();
  await expect(page).toHaveURL(/\/timetable\/busy$/);
  const add = page.getByRole("region", { name: "Add a commitment" });
  await add.getByLabel("Starts on").fill(kolkataDate(2));
  await add.getByLabel("Start time").fill("18:00");
  await add.getByLabel("End time").fill("19:30");
  await add
    .getByLabel("Label (optional, only you see it)")
    .fill("Therapy session");
  await add.getByRole("button", { name: "Add commitment" }).click();
  await expect(page.getByTestId("notice")).toHaveText("Commitment added.");
  await expect(page.getByTestId("upcoming-blocks")).toContainText(
    "Therapy session",
  );
  await page.getByRole("link", { name: /^Edit / }).click();
  await page
    .getByTestId("upcoming-blocks")
    .getByLabel("End time")
    .fill("20:00");
  await page.getByRole("button", { name: "Save commitment" }).click();
  await expect(page.getByTestId("notice")).toHaveText("Commitment saved.");
  await expect(page.getByTestId("upcoming-blocks")).toContainText(
    "18:00 to 20:00",
  );

  // A friend sees the timetable but never the commitment or holiday labels.
  await befriend(owner, friend);
  await friend.page.goto(`/people/${owner.username}`);
  // Scoped to the week grid: on a Monday the day agenda lists Physics too.
  await expect(
    friend.page.getByTestId("week-grid").getByText("Physics"),
  ).toBeVisible();
  await expect(friend.page.getByText("Therapy session")).toHaveCount(0);
  await expect(friend.page.getByText("Diwali break")).toHaveCount(0);

  // Deleting asks first.
  await page.goto("/timetable/busy");
  await page.getByRole("link", { name: /^Delete / }).click();
  await page.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByTestId("notice")).toHaveText("Commitment deleted.");
  await expect(page.getByText("No upcoming commitments.")).toBeVisible();
});
