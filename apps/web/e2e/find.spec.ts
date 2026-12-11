import { expect, test, type Page } from "@playwright/test";
import { befriend, onboardedPerson } from "./helpers";

// Task 030d: common availability search with real accounts. Exact windows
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
  await page.getByRole("link", { name: "Edit classes" }).click();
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

async function searchMonday(page: Page) {
  await page.getByLabel("Dates").selectOption("custom");
  await page.getByLabel("From", { exact: true }).fill(nextMonday());
  await page.getByLabel("To", { exact: true }).fill(nextMonday());
  await page.getByLabel("Start time (optional)", { exact: true }).fill("09:00");
  await page.getByLabel("End time (optional)", { exact: true }).fill("12:00");
  await page.getByLabel("At least").selectOption("30");
  await page.getByRole("button", { name: "Find times" }).click();
}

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

  // Asha starts from Home and picks Ravi.
  await asha.page.goto("/home");
  await asha.page.getByRole("link", { name: "Find a time" }).click();
  await expect(asha.page).toHaveURL(/\/find$/);
  await expect(asha.page.getByLabel(/^You \(Asha Rao\)/)).toBeChecked();
  await asha.page.getByRole("checkbox", { name: /Ravi Kumar/ }).check();
  await searchMonday(asha.page);

  const results = asha.page.getByRole("region", { name: /everyone is free/ });
  await expect(
    asha.page.getByRole("heading", { name: "2 times when everyone is free" }),
  ).toBeVisible();
  await expect(results.getByRole("listitem")).toHaveText([
    /09:00 to 10:00 \(1 hour\)/,
    /11:00 to 12:00 \(1 hour\)/,
  ]);
  await expect(results).toContainText("For you and Ravi Kumar");
  await expect(asha.page.getByText("Organic chemistry")).toHaveCount(0);

  // Sharing (AC-23): the text holds the confirmed times and no names or class
  // details until names are chosen, and WhatsApp gets the same text.
  const share = asha.page.getByRole("region", { name: "Share these times" });
  const shared = share.getByRole("textbox", { name: "Text to share" });
  await expect(shared).toHaveValue(/09:00 to 10:00/);
  await expect(shared).toHaveValue(/11:00 to 12:00/);
  await expect(shared).not.toHaveValue(/Ravi|Asha|Organic/);
  await share.getByRole("checkbox", { name: "Include names" }).check();
  await expect(shared).toHaveValue(/\(you and Ravi Kumar\)/);
  await expect(shared).not.toHaveValue(new RegExp(ravi.username));
  await expect(
    share.getByRole("link", { name: "Share on WhatsApp" }),
  ).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=Free%20times%20for%202/);
  await share.getByRole("checkbox", { name: "Include names" }).uncheck();

  // The calendar shows the same two windows, each linked to its list entry,
  // and works from the keyboard (AC-18, AC-26).
  await asha.page.getByRole("link", { name: "List and calendar" }).click();
  const grid = asha.page.getByRole("region", { name: /^Calendar/ });
  const pieces = grid.getByRole("link", { name: /^Everyone free/ });
  await expect(pieces).toHaveCount(2);
  await expect(pieces.first()).toHaveAccessibleName(/09:00 to 10:00, 1 hour/);
  await expect(pieces.last()).toHaveAccessibleName(/11:00 to 12:00, 1 hour/);
  await pieces.first().focus();
  await asha.page.keyboard.press("Enter");
  await expect(asha.page).toHaveURL(/#w-\d+$/);

  // Meera has no timetable: she stays in the search and nothing is confirmed.
  await asha.page.getByRole("checkbox", { name: /Meera Das/ }).check();
  await asha.page.getByRole("button", { name: "Find times" }).click();
  await expect(
    asha.page.getByRole("heading", { name: "No times found" }),
  ).toBeVisible();
  await expect(
    asha.page.getByText(/Meera Das's timetable doesn't cover enough/),
  ).toBeVisible();

  // Back to Asha and Ravi, then Ravi ends the friendship.
  await asha.page.getByRole("checkbox", { name: /Meera Das/ }).uncheck();
  await asha.page.getByRole("button", { name: "Find times" }).click();
  await expect(
    asha.page.getByRole("heading", { name: "2 times when everyone is free" }),
  ).toBeVisible();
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
  await expect(
    asha.page.getByRole("heading", { name: /everyone is free|No times/ }),
  ).toHaveCount(0);
  await expect(
    asha.page.getByRole("checkbox", { name: new RegExp(`@${ravi.username}`) }),
  ).toBeChecked();

  // Only an explicit change removes him.
  await asha.page.getByRole("link", { name: "search without them" }).click();
  await expect(
    asha.page.getByRole("heading", { name: "2 times when everyone is free" }),
  ).toBeVisible();
  await expect(
    asha.page.getByRole("region", { name: /everyone is free/ }),
  ).toContainText("For you, at least");
});

test("a group link picks its members", async ({ browser, request }) => {
  const owner = await onboardedPerson(browser, request, "Owen Shah");
  const member = await onboardedPerson(browser, request, "Mina Roy");
  await owner.page.goto("/groups");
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
  await expect(owner.page.getByText("1 person picked")).toBeVisible();
});
