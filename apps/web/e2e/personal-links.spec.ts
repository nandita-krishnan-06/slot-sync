import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 025d: a personal link and QR code lead to a friend request, which the
// link's owner still has to accept (REL-01, AC-02).
test("a personal link sends a friend request that still needs accepting", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // Invite opens a dialog with the link, its QR code and its settings.
  await asha.page.goto("/people");
  await asha.page.getByRole("link", { name: "Invite", exact: true }).click();
  const invite = asha.page.getByRole("dialog", { name: "Invite a friend" });
  await invite.getByRole("button", { name: "Create my link" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    "Your new invitation link is ready.",
  );
  await expect(asha.page.getByTestId("qr-code")).toBeVisible();
  const link = await asha.page.getByLabel("Your invitation link").inputValue();
  expect(link).toMatch(/\/invite\/[A-Za-z0-9_-]{22}$/);

  await ravi.page.goto(link);
  await expect(
    ravi.page.getByRole("heading", { name: "Connect with Asha Rao" }),
  ).toBeVisible();
  await ravi.page.getByRole("button", { name: "Send friend request" }).click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${asha.username}.`,
  );

  // Opening it again changes nothing.
  await ravi.page.goto(link);
  await expect(
    ravi.page.getByText("You've already sent a request."),
  ).toBeVisible();

  // Not friends until Asha accepts.
  await ravi.page.goto("/people");
  await expect(ravi.page.getByText("No friends yet.")).toBeVisible();
  await asha.page.goto("/people?tab=requests");
  await asha.page
    .getByTestId("incoming-requests")
    .getByRole("button", { name: "Accept request from Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `You and @${ravi.username} are now friends.`,
  );

  // A new link replaces the old one, which then fails like any invalid link.
  await asha.page.goto("/people?invite=1");
  await invite.getByText("Link settings").click();
  await invite.getByRole("button", { name: "Make a new link" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    "Any older link no longer works.",
  );
  await ravi.page.goto(link);
  await expect(
    ravi.page.getByRole("heading", { name: "This invitation can't be used" }),
  ).toBeVisible();
});
