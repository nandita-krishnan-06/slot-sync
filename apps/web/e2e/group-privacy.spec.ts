import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

// Task 025e: a group member sees the member's per-group setting, with a
// plain explanation, and leaving the group ends that access.
test("group visibility applies to members and ends when they leave", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  await asha.page.goto("/groups?new=1");
  await asha.page.getByLabel("Group name").fill("Physics lab");
  await asha.page.getByRole("button", { name: "Create" }).click();
  await expect(asha.page.getByTestId("notice")).toContainText(
    "You created Physics lab.",
  );
  const groupUrl = asha.page.url().split("?")[0];
  const link = await asha.page
    .getByLabel("Invitation link 1", { exact: true })
    .inputValue();

  await ravi.page.goto(link);
  await ravi.page.getByRole("button", { name: "Join group" }).click();
  await expect(ravi.page.getByTestId("notice")).toHaveText(
    "You joined Physics lab.",
  );

  // Asha limits what the group sees, from the group page.
  await asha.page.goto(groupUrl);
  await asha.page
    .getByLabel(/Members see your timetable at this level/)
    .selectOption("availability");
  await asha.page
    .getByRole("region", { name: "What this group sees of you" })
    .getByRole("button", { name: "Save group setting" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Saved what Physics lab sees of your timetable.",
  );

  // Ravi is not her friend, yet appears in her privacy list through the group.
  await asha.page.goto("/settings/privacy");
  await expect(
    asha.page
      .getByRole("group", { name: "What Physics lab sees" })
      .getByRole("button", { name: "Free or busy" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(asha.page.getByTestId(`explain-${ravi.username}`)).toHaveText(
    "Ravi Kumar sees only when you are free or busy, because of the group you share.",
  );

  // Leaving ends the group-derived access.
  await ravi.page.goto(groupUrl);
  await ravi.page.getByRole("link", { name: "Leave group" }).click();
  await ravi.page.getByRole("button", { name: "Leave group" }).click();
  await expect(ravi.page.getByTestId("notice")).toContainText(
    "You left the group.",
  );
  await asha.page.goto("/settings/privacy");
  await expect(asha.page.getByTestId(`explain-${ravi.username}`)).toHaveCount(
    0,
  );
  await expect(
    asha.page.getByText("No friends or group members yet."),
  ).toBeVisible();
});
