import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 025a: create, rename and delete a group; outsiders see nothing.
// Joining by invitation arrives in 025b and is tested there.
test("an owner manages a private group that outsiders cannot see", async ({
  browser,
  request,
}) => {
  const owner = await onboardedPerson(browser, request, "Owner Olu");
  const outsider = await onboardedPerson(browser, request, "Outsider Otto");

  await expect(owner.page.getByTestId("home-groups")).toHaveCount(0);
  // No groups yet: People > Groups offers New group, which opens a dialog.
  await owner.page.goto("/groups");
  await expect(owner.page.getByText("No groups yet.")).toBeVisible();
  await owner.page.goto("/home");
  await owner.page
    .getByRole("region", { name: "Your groups" })
    .getByRole("link", { name: "New group" })
    .click();
  await expect(
    owner.page.getByRole("dialog", { name: "New group" }),
  ).toBeVisible();
  await owner.page.getByLabel("Group name").fill("Physics lab");
  await owner.page.getByRole("button", { name: "Create" }).click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "You created Physics lab.",
  );
  await expect(
    owner.page.getByRole("heading", { level: 1, name: "Physics lab" }),
  ).toBeVisible();
  await expect(owner.page.getByTestId("members")).toContainText(
    `@${owner.username}`,
  );
  const groupUrl = owner.page.url().split("?")[0];

  // The outsider gets the same page as for a group that does not exist.
  await outsider.page.goto(groupUrl);
  await expect(
    outsider.page.getByRole("heading", { name: "Group not found" }),
  ).toBeVisible();
  await expect(outsider.page.getByText("Physics lab")).toHaveCount(0);

  await owner.page.getByRole("link", { name: "Rename group" }).click();
  await owner.page.getByLabel("New group name").fill("Exam prep");
  await owner.page.getByRole("button", { name: "Save name" }).click();
  await expect(owner.page.getByTestId("notice")).toHaveText(
    "Group renamed to Exam prep.",
  );

  await owner.page.goto("/home");
  await expect(owner.page.getByTestId("home-groups")).toContainText(
    "Exam prep",
  );

  await owner.page.goto(groupUrl);
  await owner.page.getByRole("link", { name: "Delete group" }).click();
  await owner.page.getByRole("button", { name: "Delete group" }).click();
  await expect(owner.page.getByTestId("notice")).toHaveText(
    "Group deleted. Nobody can see it any more.",
  );
  await expect(owner.page.getByTestId("groups")).toHaveCount(0);
});
