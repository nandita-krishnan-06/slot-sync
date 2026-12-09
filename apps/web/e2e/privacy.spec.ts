import { expect, test } from "@playwright/test";
import { onboardedPerson } from "./helpers";

test("privacy default and per-friend settings, with plain explanations", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // Before any friends, the page shows the full-timetable default.
  await asha.page.getByRole("link", { name: "Privacy settings" }).click();
  await expect(asha.page).toHaveURL(/\/settings\/privacy$/);
  await expect(asha.page.getByLabel(/Full timetable/)).toBeChecked();
  await expect(asha.page.getByText("No friends yet.")).toBeVisible();

  // Become friends.
  await asha.page.goto(`/people?u=${ravi.username}`);
  await asha.page
    .getByRole("button", { name: "Send friend request to Ravi Kumar" })
    .click();
  await ravi.page.goto("/people");
  await ravi.page
    .getByRole("button", { name: "Accept request from Asha Rao" })
    .click();

  // From Ravi's page, Asha reaches his privacy setting.
  await asha.page.goto(`/people/${ravi.username}`);
  await asha.page
    .getByRole("link", {
      name: "Choose what Ravi Kumar sees of your timetable",
    })
    .click();
  const explanation = asha.page.getByTestId(`explain-${ravi.username}`);
  await expect(explanation).toHaveText(
    "Ravi Kumar sees your full timetable, including subjects and classrooms, because of your default.",
  );

  // Change the default with the keyboard.
  await asha.page
    .getByLabel(/Availability only/)
    .first()
    .focus();
  await asha.page.keyboard.press("Space");
  await asha.page.getByRole("button", { name: "Save default" }).click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Your default has been saved.",
  );
  await expect(explanation).toHaveText(
    "Ravi Kumar sees only when you are free or busy, because of your default.",
  );

  // A per-friend choice wins over the default...
  await asha.page.getByLabel("What Ravi Kumar sees").selectOption("full");
  await asha.page
    .getByRole("button", { name: "Save setting for Ravi Kumar" })
    .click();
  await expect(explanation).toHaveText(
    "Ravi Kumar sees your full timetable, including subjects and classrooms, because you chose this for them.",
  );

  // ...and grants nothing once the friendship ends.
  await asha.page.goto(`/people/${ravi.username}?confirm=remove`);
  await asha.page
    .getByRole("button", { name: "Remove friend Ravi Kumar" })
    .click();
  await asha.page.goto("/settings/privacy");
  await expect(explanation).toHaveText(
    "Ravi Kumar sees nothing: you are not friends. Your setting for them is kept but has no effect.",
  );
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(ravi.page.getByRole("heading", { name: "About" })).toHaveCount(
    0,
  );

  // Going back to the default removes the kept setting.
  await asha.page.getByLabel("What Ravi Kumar sees").selectOption("default");
  await asha.page
    .getByRole("button", { name: "Save setting for Ravi Kumar" })
    .click();
  await expect(asha.page.getByText("No friends yet.")).toBeVisible();
});
