import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 025c, AC-34: transfer, then the former owner can leave; the new owner
// removes someone, who loses access straight away.
test("ownership moves to a member, the old owner leaves, a member is removed", async ({
  browser,
  request,
}) => {
  const owner = await onboardedPerson(browser, request, "Owner Olu");
  const heir = await onboardedPerson(browser, request, "Heir Hana");
  const member = await onboardedPerson(browser, request, "Member Mira");

  await owner.page.goto("/groups?new=1");
  await owner.page.getByLabel("Group name").fill("Robotics club");
  await owner.page.getByRole("button", { name: "Create" }).click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "You created Robotics club.",
  );
  const groupUrl = owner.page.url().split("?")[0];
  const link = await owner.page
    .getByLabel("Invitation link 1", { exact: true })
    .inputValue();

  for (const person of [heir, member]) {
    await person.page.goto(link);
    await person.page.getByRole("button", { name: "Join group" }).click();
    await expect(person.page.getByTestId("notice")).toHaveText(
      "You joined Robotics club.",
    );
  }

  // The group's card shows the other members' faces, the count and a
  // shortcut to Find.
  await owner.page.goto("/groups");
  const card = owner.page
    .getByRole("article")
    .filter({ hasText: "Robotics club" });
  await expect(card).toContainText("3 members, you own it");
  await expect(card.getByTestId("default-avatar")).toHaveCount(2);
  await expect(
    card.getByRole("link", { name: "Find a time for Robotics club" }),
  ).toHaveAttribute("href", /\/find\?group=/);

  // Members have no owner controls.
  await expect(heir.page.getByRole("link", { name: /^Remove / })).toHaveCount(
    0,
  );

  await owner.page.goto(groupUrl);
  await owner.page
    .getByRole("link", { name: "Make Heir Hana the owner" })
    .click();
  await owner.page
    .getByRole("button", { name: "Make Heir Hana owner" })
    .click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "Ownership handed over.",
  );
  await expect(
    owner.page.getByRole("link", { name: "Delete group" }),
  ).toHaveCount(0);

  await owner.page.getByRole("link", { name: "Leave group" }).click();
  await owner.page.getByRole("button", { name: "Leave group" }).click();
  await expect(owner.page.getByTestId("notice")).toContainText(
    "You left the group.",
  );
  await owner.page.goto(groupUrl);
  await expect(
    owner.page.getByRole("heading", { name: "Group not found" }),
  ).toBeVisible();

  await heir.page.goto(groupUrl);
  await heir.page
    .getByRole("link", { name: "Remove Member Mira from the group" })
    .click();
  await heir.page.getByRole("button", { name: "Remove Member Mira" }).click();
  await expect(heir.page.getByTestId("notice")).toContainText(
    "Member removed.",
  );
  await expect(heir.page.getByTestId("members")).not.toContainText(
    "Member Mira",
  );

  await member.page.goto(groupUrl);
  await expect(
    member.page.getByRole("heading", { name: "Group not found" }),
  ).toBeVisible();
});
