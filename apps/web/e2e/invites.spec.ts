import { expect, test, type Page } from "@playwright/test";
import {
  completeOnboarding,
  onboardedPerson,
  signUpAndConfirm,
} from "./helpers";

async function createGroup(page: Page, name: string): Promise<string> {
  await page.goto("/groups?new=1");
  await page.getByLabel("Group name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("notice")).toContainText(
    `You created ${name}.`,
  );
  return page.url().split("?")[0];
}

async function linkValue(page: Page, index = 1): Promise<string> {
  return page
    .getByLabel(`Invitation link ${index}`, { exact: true })
    .inputValue();
}

// Task 025b, AC-02: a brand-new person opens an invitation signed out, signs
// up, confirms their email, finishes onboarding and lands back on the
// invitation, then joins without becoming anyone's friend.
test("a new person joins a group from an invitation opened signed out", async ({
  browser,
  request,
}) => {
  const owner = await onboardedPerson(browser, request, "Owner Olu");
  const groupUrl = await createGroup(owner.page, "Physics lab");
  const link = await linkValue(owner.page);
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{22}$/);

  const page = await (await browser.newContext()).newPage();
  await page.goto(link);
  // Signed out: no group details at all (decision D6).
  await expect(
    page.getByRole("heading", { name: "You've been invited to SlotSync" }),
  ).toBeVisible();
  await expect(page.getByText("Physics lab")).toHaveCount(0);
  await page.getByRole("link", { name: "Create an account" }).click();

  const suffix = await signUpAndConfirm(page, request);
  const username = await completeOnboarding(page, "New Nila", suffix);
  await expect(page).toHaveURL(link);
  await expect(
    page.getByRole("heading", { name: "Join Physics lab" }),
  ).toBeVisible();
  await expect(page.getByText("Owner Olu")).toBeVisible();
  await expect(page.getByText(/full timetable/)).toBeVisible();

  await page.getByRole("button", { name: "Join group" }).click();
  await expect(page.getByTestId("notice")).toHaveText(
    "You joined Physics lab.",
  );
  await expect(page.getByTestId("members")).toContainText(`@${owner.username}`);
  await expect(page.getByTestId("members")).toContainText(`@${username}`);

  // Members share the owner's links but cannot create or withdraw them (D2).
  await expect(page.getByTestId("invite-links")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create link" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: /^Withdraw/ })).toHaveCount(0);

  // Opening the link again changes nothing.
  await page.goto(link);
  await expect(page.getByText("You're already a member.")).toBeVisible();

  // Joining a group made nobody a friend.
  await page.goto("/people");
  await expect(page.getByText("No friends yet.")).toBeVisible();

  await owner.page.goto(groupUrl);
  await expect(owner.page.getByTestId("members")).toContainText(`@${username}`);
});

// AC-04: a used-up or withdrawn link admits nobody and reveals nothing.
test("a one-person link stops working once used, and withdrawn links fail", async ({
  browser,
  request,
}) => {
  const owner = await onboardedPerson(browser, request, "Owner Olu");
  const first = await onboardedPerson(browser, request, "First Fatima");
  const second = await onboardedPerson(browser, request, "Second Sam");
  const groupUrl = await createGroup(owner.page, "Exam prep");

  await owner.page
    .getByLabel("Who can join")
    .selectOption({ label: "1 person" });
  await owner.page.getByLabel("Expires after").selectOption({ label: "1 day" });
  await owner.page.getByRole("button", { name: "Create link" }).click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "New invitation link created.",
  );
  // Newest first: the one-person link is link 1, the default link is link 2.
  await expect(owner.page.getByTestId("invite-links")).toContainText(
    "0 of 1 places used",
  );
  const single = await linkValue(owner.page, 1);
  const standard = await linkValue(owner.page, 2);

  await first.page.goto(single);
  await first.page.getByRole("button", { name: "Join group" }).click();
  await expect(first.page.getByTestId("notice")).toHaveText(
    "You joined Exam prep.",
  );

  await second.page.goto(single);
  await expect(
    second.page.getByRole("heading", { name: "This invitation can't be used" }),
  ).toBeVisible();
  await expect(second.page.getByText("Exam prep")).toHaveCount(0);

  // The owner withdraws the remaining link; it then fails the same way.
  await owner.page.goto(groupUrl);
  await owner.page
    .getByRole("button", { name: "Withdraw invitation link 1" })
    .click();
  await expect(owner.page.getByTestId("notice")).toHaveText(
    "Link withdrawn. Nobody else can join with it.",
  );
  await second.page.goto(standard);
  await expect(
    second.page.getByRole("heading", { name: "This invitation can't be used" }),
  ).toBeVisible();

  // The outsider still cannot see the group itself.
  await second.page.goto(groupUrl);
  await expect(
    second.page.getByRole("heading", { name: "Group not found" }),
  ).toBeVisible();
});
