import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

test("blocking hides the blocker and ends the friendship; unblocking restores nothing", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // Become friends.
  await asha.page.goto(`/people?u=${ravi.username}`);
  await asha.page
    .getByRole("button", { name: "Send friend request to Ravi Kumar" })
    .click();
  await ravi.page.goto("/people");
  await ravi.page
    .getByRole("button", { name: "Accept request from Asha Rao" })
    .click();
  await expect(ravi.page.getByTestId("friends")).toContainText("Asha Rao");

  // Asha blocks Ravi from his page, after a confirmation step.
  await asha.page.goto(`/people/${ravi.username}`);
  await asha.page.getByRole("link", { name: "Block Ravi Kumar" }).click();
  await expect(asha.page.getByText(/They won.t be told/)).toBeVisible();
  await asha.page.getByRole("button", { name: "Block Ravi Kumar" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    `You blocked @${ravi.username}.`,
  );
  await expect(
    asha.page.getByText("You have blocked this person."),
  ).toBeVisible();

  // For Ravi, Asha no longer exists: no friendship, no page, no search hit.
  await ravi.page.goto("/people");
  await expect(ravi.page.getByText("No friends yet.")).toBeVisible();
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(
    ravi.page.getByRole("heading", { name: "Person not found" }),
  ).toBeVisible();
  await ravi.page.goto(`/people?u=${asha.username}`);
  await expect(ravi.page.getByRole("status")).toHaveText(
    `No one has the username @${asha.username}.`,
  );

  // Asha unblocks from her blocked list. Nothing comes back.
  await asha.page.goto("/people");
  await asha.page
    .getByTestId("blocked")
    .getByRole("button", { name: "Unblock Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    `You unblocked @${ravi.username}.`,
  );
  await expect(
    asha.page.getByText("You haven't blocked anyone."),
  ).toBeVisible();
  await expect(asha.page.getByText("No friends yet.")).toBeVisible();

  await ravi.page.goto(`/people/${asha.username}`);
  await expect(
    ravi.page.getByRole("button", { name: "Send friend request to Asha Rao" }),
  ).toBeVisible();
});
