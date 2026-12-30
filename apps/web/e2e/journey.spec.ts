import { expect, test, type Page } from "@playwright/test";
import {
  completeOnboarding,
  onboardedPerson,
  openAccountMenu,
  PASSWORD,
  signOut,
  signUpAndConfirm,
} from "./helpers";

// Task 033d: the integrated MVP journey (milestone 16, plan D8). Three real
// accounts, each created through the sign-up form and confirmed through
// the real Mailpit email, use the product end to end: a group invitation
// to a brand-new person, timetables, a friend request answered from its
// notification, a profile photo, a common search over a group and a
// friend, sharing, Free Right Now, and signing out and back in to find
// everything still there. No API shortcuts and no direct database writes:
// every step goes through the web app, the API and PostgreSQL.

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

/** Starts a semester and saves a confirmed week of Monday classes. */
async function confirmWeek(page: Page, classes: [string, string, string][]) {
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Timetable" })
    .click();
  await expect(page).toHaveURL(/\/timetable$/);
  await page.getByRole("button", { name: "Start semester" }).click();
  await expect(page.getByTestId("notice")).toContainText("Semester started.");
  await page.getByRole("link", { name: "Edit as a list" }).click();
  for (const [start, end, subject] of classes) {
    const form = page.getByRole("region", { name: "Add a class" });
    await form.getByRole("checkbox", { name: "Monday" }).check();
    await form.getByLabel("Starts").fill(start);
    await form.getByLabel("Ends").fill(end);
    await form.getByLabel("Subject").fill(subject);
    await form.getByRole("button", { name: "Add class" }).click();
  }
  await page.getByRole("button", { name: "Save and confirm complete" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "Timetable saved and confirmed as complete.",
  );
}

// A tiny synthetic PNG (64 x 48, one colour).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAARUlEQVR42u3PAQkAMAgAMH0GwxrHqG8hCFuDZfXEZS+OExAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQENjzAVVrAYzHxjhOAAAAAElFTkSuQmCC",
  "base64",
);

test("three students use SlotSync end to end with real accounts", async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);

  // 1. Two students sign up, confirm by email and finish onboarding.
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // 2. Asha creates a group from People > Groups and copies its link.
  await asha.page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "People" })
    .click();
  await asha.page
    .getByRole("navigation", { name: "People" })
    .getByRole("link", { name: "Groups" })
    .click();
  await asha.page.getByRole("link", { name: "New group" }).click();
  await asha.page.getByLabel("Group name").fill("Study circle");
  await asha.page.getByRole("button", { name: "Create" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    "You created Study circle.",
  );
  const groupUrl = asha.page.url().split("?")[0];
  const invite = await asha.page
    .getByLabel("Invitation link 1", { exact: true })
    .inputValue();

  // 3. Meera has no account. She opens the link, signs up, confirms, finishes
  //    onboarding, lands back on the invitation and joins.
  const meeraPage = await (await browser.newContext()).newPage();
  await meeraPage.goto(invite);
  await meeraPage.getByRole("link", { name: "Create an account" }).click();
  const suffix = await signUpAndConfirm(meeraPage, request);
  await completeOnboarding(meeraPage, "Meera Das", suffix);
  await expect(meeraPage).toHaveURL(invite);
  await meeraPage.getByRole("button", { name: "Join group" }).click();
  await expect(meeraPage.getByTestId("notice")).toHaveText(
    "You joined Study circle.",
  );

  // 4. Timetables: Asha has Monday 10:00 to 11:00, Meera 09:00 to 09:30,
  //    Ravi a confirmed empty week.
  await confirmWeek(asha.page, [["10:00", "11:00", "Organic chemistry"]]);
  await confirmWeek(meeraPage, [["09:00", "09:30", "Linear algebra"]]);
  await confirmWeek(ravi.page, []);

  // 5. A friend request, answered from its notification.
  await asha.page.goto(`/people?u=${ravi.username}`);
  await asha.page
    .getByRole("button", { name: /^Send friend request to / })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${ravi.username}.`,
  );
  await ravi.page.goto("/home");
  await ravi.page
    .getByRole("navigation", { name: "Account" })
    .getByRole("link", { name: "Notifications, 1 unread" })
    .click();
  await expect(ravi.page.getByTestId("notification")).toContainText(
    "Asha Rao sent you a friend request.",
  );
  await ravi.page
    .getByRole("button", {
      name: `Accept friend request from @${asha.username}`,
    })
    .click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    `You and @${asha.username} are now friends.`,
  );

  // 6. Asha adds a photo; Ravi, now a friend, sees it (default: Friends).
  await (await openAccountMenu(asha.page))
    .getByRole("link", { name: "Profile" })
    .click();
  await asha.page.getByRole("link", { name: "Add a photo" }).click();
  await asha.page.getByLabel("Choose a photo").setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: PNG,
  });
  await asha.page.getByRole("button", { name: "Save photo" }).click();
  await expect(asha.page.getByTestId("photo-notice")).toHaveText(
    "Photo saved.",
  );
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(ravi.page.getByTestId("photo-avatar")).toBeVisible();

  // 7. Asha searches with her group (herself and Meera) plus Ravi.
  await asha.page.goto(groupUrl);
  await asha.page
    .getByRole("link", { name: "Find a time with this group" })
    .click();
  await expect(
    asha.page.getByRole("checkbox", { name: /Meera Das/ }),
  ).toBeChecked();
  await asha.page.getByRole("checkbox", { name: /Ravi Kumar/ }).check();
  await asha.page.getByText("More options").click();
  await asha.page.getByRole("radio", { name: "Choose dates" }).check();
  await asha.page.getByLabel("From", { exact: true }).fill(nextMonday());
  await asha.page.getByLabel("To", { exact: true }).fill(nextMonday());
  await asha.page
    .getByLabel("Start time (optional)", { exact: true })
    .fill("09:00");
  await asha.page
    .getByLabel("End time (optional)", { exact: true })
    .fill("12:00");
  await asha.page.getByRole("radio", { name: "30 minutes" }).check();
  await expect(asha.page).toHaveURL(/min=30/);

  const times = asha.page.getByRole("region", { name: /times? work/ });
  await expect(times.getByRole("heading")).toHaveText(/: 2 times work$/);
  await expect(times.locator(".find-row-time")).toHaveText([
    "09:30–10:00",
    "11:00–12:00",
  ]);
  // Class details never reach other people's results.
  await expect(asha.page.getByText("Linear algebra")).toHaveCount(0);

  // 8. Sharing: the message carries the time and no names by default.
  await times.getByRole("button", { name: /^Share .*09:30 to 10:00/ }).click();
  const sheet = asha.page.getByRole("dialog", { name: "Share this time" });
  await expect(sheet.locator(".find-sheet-text")).toContainText(
    "09:30 to 10:00",
  );
  await expect(sheet.locator(".find-sheet-text")).not.toContainText(
    /Ravi|Meera|Asha|chemistry|algebra/,
  );
  await sheet.getByRole("button", { name: "Close" }).click();

  // 9. Free Right Now: Ravi's empty week makes him free. Coverage starts at
  //    the first whole minute after his semester started (decision 082), so
  //    Home may need its own refresh first.
  await asha.page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Home" })
    .click();
  const freeNow = asha.page.getByRole("region", { name: "Free right now" });
  await expect(
    freeNow.getByRole("link", { name: "Ravi Kumar", exact: true }),
  ).toBeVisible({
    timeout: 75_000,
  });

  // 10. Everything persists: Asha signs out and back in with her password.
  const email = `e2e-${asha.username.slice("e2e_".length)}@example.test`;
  await signOut(asha.page);
  await expect(asha.page).toHaveURL(/\/sign-in$/);
  await asha.page.getByLabel("Email").fill(email);
  await asha.page.getByLabel("Password").fill(PASSWORD);
  await asha.page.getByRole("button", { name: "Sign in" }).click();
  await expect(asha.page).toHaveURL(/\/home$/);
  const account = await openAccountMenu(asha.page);
  await expect(account.getByText(`@${asha.username}`)).toBeVisible();
  await asha.page.keyboard.press("Escape");
  await expect(asha.page.getByTestId("photo-avatar")).toBeVisible();
  await expect(asha.page.getByTestId("home-groups")).toContainText(
    "Study circle",
  );
  await asha.page.goto("/people");
  await expect(
    asha.page.getByRole("link", { name: "Ravi Kumar" }).first(),
  ).toBeVisible();
  await asha.page.goto("/timetable");
  await expect(asha.page.getByText("Organic chemistry").first()).toBeVisible();
});
