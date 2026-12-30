import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 032d: in-app notifications with real accounts (AC-22). Delivery and
// read state, responding from the notification, a disabled preference
// triggered again, and access lost through a block.

test("friend requests notify, preferences stop them, and a block removes them", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");
  const meera = await onboardedPerson(browser, request, "Meera Das");

  // Asha asks Ravi.
  await asha.page.goto(`/people?u=${ravi.username}`);
  await asha.page
    .getByRole("button", { name: "Send friend request to Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${ravi.username}.`,
  );

  // Ravi sees one unread on Home and answers from the notification.
  await ravi.page.goto("/home");
  await ravi.page
    .getByRole("link", { name: "Notifications, 1 unread" })
    .click();
  await expect(ravi.page).toHaveURL(/\/notifications$/);
  const item = ravi.page.getByTestId("notification");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Unread:");
  await expect(item).toContainText("Asha Rao sent you a friend request.");
  await item
    .getByRole("button", {
      name: `Accept friend request from @${asha.username}`,
    })
    .click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    `You and @${asha.username} are now friends.`,
  );
  await expect(item).toContainText("No longer pending.");
  await expect(item).not.toContainText("Unread:");
  // Grouped under the day it arrived, and the header count follows at once.
  await expect(
    ravi.page.getByRole("heading", { name: "Today", level: 3 }),
  ).toBeVisible();
  await expect(
    ravi.page.getByRole("link", { name: "Notifications, none unread" }),
  ).toBeVisible();

  // Asha hears that it was accepted, and opening it marks it read.
  await asha.page.goto("/home");
  await asha.page
    .getByRole("link", { name: "Notifications, 1 unread" })
    .click();
  await expect(asha.page.getByTestId("notification")).toContainText(
    "Ravi Kumar accepted your friend request.",
  );
  await asha.page.getByRole("button", { name: "View profile" }).click();
  await expect(asha.page).toHaveURL(new RegExp(`/people/${ravi.username}$`));
  await asha.page.goto("/home");
  await expect(
    asha.page.getByRole("link", { name: "Notifications, none unread" }),
  ).toBeVisible();

  // Ravi turns off friend request notifications; Meera's request then
  // arrives as a request but not as a notification.
  await ravi.page.goto("/settings/notifications");
  await ravi.page
    .getByRole("checkbox", { name: "Someone sends me a friend request" })
    .uncheck();
  await ravi.page.getByRole("button", { name: "Save" }).click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    "Notification settings saved.",
  );
  await expect(
    ravi.page.getByRole("checkbox", {
      name: "Someone sends me a friend request",
    }),
  ).not.toBeChecked();
  await meera.page.goto(`/people?u=${ravi.username}`);
  await meera.page
    .getByRole("button", { name: "Send friend request to Ravi Kumar" })
    .click();
  await expect(meera.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${ravi.username}.`,
  );
  await ravi.page.goto("/notifications");
  await expect(ravi.page.getByTestId("notification")).toHaveCount(1);
  await expect(ravi.page.getByText("Meera Das")).toHaveCount(0);
  await ravi.page.goto("/people?tab=requests");
  await expect(ravi.page.getByTestId("incoming-requests")).toContainText(
    "Meera Das",
  );

  // Ravi blocks Asha: her notification about him is gone, and so is his.
  await ravi.page.goto(`/people/${asha.username}`);
  await ravi.page.getByRole("link", { name: "Block Asha Rao" }).click();
  await ravi.page.getByRole("button", { name: "Block Asha Rao" }).click();
  await expect(ravi.page.getByTestId("notice")).toContainText("blocked");
  await asha.page.goto("/notifications");
  await expect(asha.page.getByTestId("notification")).toHaveCount(0);
  await expect(asha.page.getByText("Ravi Kumar")).toHaveCount(0);
  await ravi.page.goto("/notifications");
  await expect(ravi.page.getByTestId("notification")).toHaveCount(0);
});
