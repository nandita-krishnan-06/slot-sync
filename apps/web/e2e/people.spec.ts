import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

test("two students become friends only after both agree, then one removes the other", async ({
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
  await asha.page.getByRole("link", { name: /^Requests/ }).click();
  await expect(asha.page.getByTestId("outgoing-requests")).toContainText(
    "Ravi Kumar",
  );

  // Ravi sees the waiting request on Home, and sending one back is refused
  // in favour of accepting Asha's (decision D2).
  await ravi.page.reload();
  await expect(
    ravi.page.getByRole("link", { name: "1 friend request waiting" }),
  ).toBeVisible();
  await ravi.page.goto(`/people?u=${asha.username}`);
  await expect(ravi.page.getByTestId("search-result")).toContainText(
    "Sent you a request",
  );

  // Ravi accepts with the keyboard, on the Requests tab (which counts it).
  await ravi.page
    .getByRole("navigation", { name: "People" })
    .getByRole("link", { name: /^Requests\b.*1 waiting$/ })
    .click();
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
  await asha.page.goto("/people?tab=requests");
  await expect(
    asha.page.getByText("You have no requests waiting"),
  ).toBeVisible();

  // Friends see each other's profile details. A friend's card opens their
  // profile in a panel (Task 037e); the address can be shared.
  await asha.page.goto("/people");
  await asha.page
    .getByTestId("friends")
    .getByRole("link", { name: "Ravi Kumar" })
    .click();
  await expect(asha.page).toHaveURL(
    new RegExp(`/people\\?person=${ravi.username}$`),
  );
  const panel = asha.page.getByRole("dialog", { name: "Ravi Kumar" });
  await expect(
    panel.getByRole("heading", { name: "Ravi Kumar" }),
  ).toBeVisible();
  await expect(
    asha.page.getByText("Indian Institute of Technology Bombay"),
  ).toBeVisible();

  // Removing asks for confirmation first, and "Keep friend" changes nothing.
  await asha.page.getByRole("link", { name: "Remove friend" }).click();
  await asha.page.getByRole("link", { name: "Keep friend" }).click();
  await expect(asha.page.getByText("You are friends.")).toBeVisible();
  await asha.page.getByRole("link", { name: "Remove friend" }).click();
  await asha.page
    .getByRole("button", { name: "Remove friend Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `You and @${ravi.username} are no longer friends.`,
  );
  await expect(
    asha.page.getByText("Indian Institute of Technology Bombay"),
  ).toHaveCount(0);

  // Ravi was not asked, and his side ends too.
  await ravi.page.goto("/people");
  await expect(ravi.page.getByText("No friends yet.")).toBeVisible();
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(
    ravi.page.getByRole("button", { name: "Send friend request to Asha Rao" }),
  ).toBeVisible();
  await expect(ravi.page.getByRole("heading", { name: "About" })).toHaveCount(
    0,
  );

  // An unknown person's page says so without detail.
  await ravi.page.goto("/people/no_such_person_here");
  await expect(
    ravi.page.getByRole("heading", { name: "Person not found" }),
  ).toBeVisible();
});
