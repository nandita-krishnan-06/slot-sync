import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

test("two students become friends only after both agree", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // Asha finds Ravi by exact username, from Home.
  await asha.page.getByRole("link", { name: "People" }).click();
  await expect(asha.page).toHaveURL(/\/people$/);
  await asha.page
    .getByLabel("Username")
    .fill(`@${ravi.username.toUpperCase()}`);
  await asha.page.getByLabel("Username").press("Enter");
  const result = asha.page.getByTestId("search-result");
  await expect(result).toContainText("Ravi Kumar");
  await expect(result).not.toContainText("Indian Institute"); // card only

  // An unknown username is reported without revealing anything else.
  await asha.page.goto("/people?u=no_such_person_here");
  await expect(asha.page.getByRole("status")).toHaveText(
    "No one has the username @no_such_person_here.",
  );

  // Asha sends a request; it waits for Ravi.
  await asha.page.goto(`/people?u=${ravi.username}`);
  await asha.page
    .getByRole("button", { name: "Send friend request to Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${ravi.username}.`,
  );
  await expect(asha.page.getByTestId("outgoing-requests")).toContainText(
    "Ravi Kumar",
  );

  // Ravi sees the waiting request on Home, and sending one back is refused
  // in favour of accepting Asha's (decision D2).
  await ravi.page.reload();
  await expect(
    ravi.page.getByRole("link", { name: "People (1 friend request waiting)" }),
  ).toBeVisible();
  await ravi.page.goto(`/people?u=${asha.username}`);
  await expect(ravi.page.getByTestId("search-result")).toContainText(
    "Sent you a request",
  );

  // Ravi accepts with the keyboard.
  await ravi.page
    .getByTestId("incoming-requests")
    .getByRole("button", {
      name: "Accept request from Asha Rao",
    })
    .focus();
  await ravi.page.keyboard.press("Enter");
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    `You and @${asha.username} are now friends.`,
  );

  await asha.page.goto(`/people?u=${ravi.username}`);
  await expect(asha.page.getByTestId("search-result")).toContainText(
    "You are friends.",
  );
  await expect(
    asha.page.getByText("You have no requests waiting"),
  ).toBeVisible();
});
