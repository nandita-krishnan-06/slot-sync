import { expect, test, type Page } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// Task 030d, redesigned in Task 037b: common availability search with real
// accounts, through avatars, More options and live search. Exact windows
// for two friends, a third with no timetable keeping the search incomplete
// (AC-15, AC-19), and access lost before a search: nothing is shown for
// fewer people, the picks stay, and only an explicit change removes them
// (AC-05, AC-16).

/** Next Monday in Asia/Kolkata, the API's default display zone. */
function nextMonday(): string {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7; // Monday is 0
  date.setUTCDate(date.getUTCDate() + 7 - weekday);
  return date.toISOString().slice(0, 10);
}

async function startSemester(page: Page, classes: [string, string][] = []) {
  await page.goto("/timetable");
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await page.getByRole("link", { name: "Edit as a list" }).click();
  for (const [start, end] of classes) {
    const form = page.getByRole("region", { name: "Add a class" });
    await form.getByRole("checkbox", { name: "Monday" }).check();
    await form.getByLabel("Starts").fill(start);
    await form.getByLabel("Ends").fill(end);
    await form.getByLabel("Subject").fill("Organic chemistry");
    await form.getByRole("button", { name: "Add class" }).click();
  }
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );
}

/**
 * Next Monday 09:00 to 12:00, at least 30 minutes, through More options.
 * The page searches by itself after each change (live search, Task 037b).
 */
async function searchMonday(page: Page) {
  await page.getByText("More options").click();
  await page.getByRole("radio", { name: "Choose dates" }).check();
  await page.getByLabel("From", { exact: true }).fill(nextMonday());
  await page.getByLabel("To", { exact: true }).fill(nextMonday());
  await page.getByLabel("Start time (optional)", { exact: true }).fill("09:00");
  await page.getByLabel("End time (optional)", { exact: true }).fill("12:00");
  await page.getByRole("radio", { name: "30 minutes" }).check();
  await expect(page).toHaveURL(/min=30/);
  await expect(page).toHaveURL(new RegExp(`to=${nextMonday()}`));
}

const dayTimes = (page: Page) =>
  page.getByRole("region", { name: /times? work|no times/ });

test("friends find exact common times, and lost access shows nothing", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  const meera = await onboardedPerson(browser, request, "Meera Das");
  await startSemester(asha.page, [["10:00", "11:00"]]);
  await startSemester(ravi.page);
  await befriend(asha, ravi);
  await befriend(asha, meera);

  // Asha starts from Home and picks Ravi by tapping his avatar.
  await asha.page.goto("/home");
  await asha.page
    .getByRole("link", { name: "Find a time", exact: true })
    .click();
  await expect(asha.page).toHaveURL(/\/find$/);
  await expect(asha.page.getByLabel(/^You \(Asha Rao\)/)).toBeChecked();
  await asha.page.getByRole("checkbox", { name: /Ravi Kumar/ }).check();
  await expect(asha.page).toHaveURL(new RegExp(`with=${ravi.username}`));
  await searchMonday(asha.page);

  const times = dayTimes(asha.page);
  await expect(times.getByRole("heading")).toHaveText(/: 2 times work$/);
  await expect(times.locator(".find-row-time")).toHaveText([
    "09:00–10:00",
    "11:00–12:00",
  ]);
  await expect(times.locator(".find-row-who").first()).toHaveText(
    "1 hour, you and Ravi Kumar",
  );
  await expect(asha.page.getByText("Organic chemistry")).toHaveCount(0);

  // The day strip and the folded list show the same times (AC-18), and
  // the day is a radio you reach from the keyboard (AC-26).
  const monday = asha.page.getByRole("radio", { name: /, 2 times$/ });
  await expect(monday).toBeChecked();
  await asha.page.getByText("Show all 2 times as a list").click();
  const all = asha.page.locator("details", { hasText: "Show all 2 times" });
  await expect(all.getByRole("listitem")).toHaveText([
    /09:00 to 10:00 \(1 hour\)/,
    /11:00 to 12:00 \(1 hour\)/,
  ]);
  await all.getByRole("link", { name: "Longest first" }).click();
  await expect(asha.page).toHaveURL(/sort=longest/);

  // Sharing one time (AC-23, requirement 4): the sheet shows the exact
  // message, with no names or class details until names are chosen.
  await times.getByRole("button", { name: /^Share .*09:00 to 10:00/ }).click();
  const sheet = asha.page.getByRole("dialog", { name: "Share this time" });
  await expect(sheet).toBeVisible();
  const message = sheet.locator(".find-sheet-text");
  await expect(message).toContainText("2 of us are both free on");
  await expect(message).toContainText("09:00 to 10:00");
  await expect(message).not.toContainText(/Ravi|Asha|Organic/);
  await sheet.getByRole("checkbox", { name: "Include names" }).check();
  await expect(message).toContainText("Ravi Kumar and I are both free on");
  await expect(message).not.toContainText(ravi.username);
  await expect(
    sheet.getByRole("link", { name: "Send on WhatsApp" }),
  ).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=Ravi%20Kumar%20and%20I/);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();

  // Meera has no timetable: she stays in the search and nothing is confirmed.
  await asha.page.getByRole("checkbox", { name: /Meera Das/ }).check();
  await expect(times.getByRole("heading")).toHaveText(/: no times$/);
  await expect(
    asha.page.getByText(/Meera Das's timetable doesn't cover enough/),
  ).toBeVisible();

  // Back to Asha and Ravi, then Ravi ends the friendship.
  await asha.page.getByRole("checkbox", { name: /Meera Das/ }).uncheck();
  await expect(times.getByRole("heading")).toHaveText(/: 2 times work$/);
  await ravi.page.goto(`/people/${asha.username}?confirm=remove`);
  await ravi.page
    .getByRole("button", { name: "Remove friend Asha Rao" })
    .click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    `You and @${asha.username} are no longer friends.`,
  );

  // The same search again: refused, results cleared, Ravi still picked.
  await asha.page.reload();
  await expect(
    asha.page.getByText(
      `You can't search with @${ravi.username} right now, so nothing was searched.`,
    ),
  ).toBeVisible();
  await expect(dayTimes(asha.page)).toHaveCount(0);
  await expect(
    asha.page.getByRole("checkbox", { name: new RegExp(`@${ravi.username}`) }),
  ).toBeChecked();

  // Only an explicit change removes him.
  await asha.page.getByRole("link", { name: "search without them" }).click();
  await expect(dayTimes(asha.page).getByRole("heading")).toHaveText(
    /: 2 times work$/,
  );
  await expect(dayTimes(asha.page).locator(".find-row-who").first()).toHaveText(
    "1 hour, you",
  );
});

test("a group link picks its members", async ({ browser, request }) => {
  const owner = await onboardedPerson(browser, request, "Owen Shah");
  const member = await onboardedPerson(browser, request, "Mina Roy");
  await owner.page.goto("/groups?new=1");
  await owner.page.getByLabel("Group name").fill("Lab partners");
  await owner.page.getByRole("button", { name: "Create" }).click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "You created Lab partners.",
  );
  const link = await owner.page
    .getByLabel("Invitation link 1", { exact: true })
    .inputValue();
  await member.page.goto(link);
  await member.page.getByRole("button", { name: "Join group" }).click();
  await expect(member.page.getByTestId("notice")).toHaveText(
    "You joined Lab partners.",
  );

  await owner.page.reload();
  await owner.page
    .getByRole("link", { name: "Find a time with this group" })
    .click();
  await expect(
    owner.page.getByRole("checkbox", { name: /Mina Roy/ }),
  ).toBeChecked();
  await expect(owner.page.getByText("2 people picked").first()).toBeVisible();
});
