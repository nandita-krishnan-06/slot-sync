import { expect, test } from "@playwright/test";
import { befriend, onboardedPerson, openAccountMenu } from "./helpers";

test("privacy default and per-friend settings, with plain explanations", async ({
  browser,
  request,
}) => {
  const asha = await onboardedPerson(browser, request, "Asha Rao");
  const ravi = await onboardedPerson(browser, request, "Ravi Kumar");

  // Before any friends, the page shows the full-timetable default.
  const account = await openAccountMenu(asha.page);
  await account.getByRole("link", { name: "Settings" }).click();
  await expect(asha.page).toHaveURL(/\/settings$/);
  await asha.page
    .getByRole("link", { name: /^Privacy Friends see your full timetable/ })
    .click();
  await expect(asha.page).toHaveURL(/\/settings\/privacy$/);
  const defaults = asha.page.getByRole("group", { name: "Your default" });
  await expect(
    defaults.getByRole("button", { name: /^Full timetable/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    asha.page.getByText("No friends or group members yet."),
  ).toBeVisible();

  // Become friends.
  await befriend(asha, ravi);

  // From Ravi's page, Asha reaches his privacy setting.
  await asha.page.goto(`/people/${ravi.username}`);
  await asha.page
    .getByRole("link", {
      name: "What Ravi sees of you",
    })
    .click();
  const explanation = asha.page.getByTestId(`explain-${ravi.username}`);
  await expect(explanation).toHaveText(
    "Ravi Kumar sees your full timetable, including subjects and classrooms, because of your default.",
  );

  // Change the default with the keyboard: one press saves it.
  await defaults.getByRole("button", { name: /^Availability only/ }).focus();
  await asha.page.keyboard.press("Space");
  await expect(asha.page.getByTestId("notice")).toHaveText(
    "Your default has been saved.",
  );
  await expect(explanation).toHaveText(
    "Ravi Kumar sees only when you are free or busy, because of your default.",
  );

  // A per-friend choice wins over the default...
  const forRavi = asha.page.getByRole("group", {
    name: "What Ravi Kumar sees",
  });
  await forRavi.getByRole("button", { name: "Full timetable" }).click();
  await expect(explanation).toHaveText(
    "Ravi Kumar sees your full timetable, including subjects and classrooms, because you chose this for them.",
  );

  // ...and grants nothing once the friendship ends.
  await asha.page.goto(`/people/${ravi.username}?confirm=remove`);
  await asha.page
    .getByRole("button", { name: "Remove friend Ravi Kumar" })
    .click();
  await expect(asha.page.getByTestId("notice")).toHaveText(
    `You and @${ravi.username} are no longer friends.`,
  );
  await asha.page.goto("/settings/privacy");
  await expect(explanation).toHaveText(
    "Ravi Kumar sees nothing: you are not friends and share no groups. Your setting for them is kept but has no effect.",
  );
  await ravi.page.goto(`/people/${asha.username}`);
  await expect(ravi.page.getByRole("heading", { name: "About" })).toHaveCount(
    0,
  );

  // Going back to the default removes the kept setting.
  await expect(
    forRavi.getByRole("button", { name: "Full timetable" }),
  ).toBeDisabled();
  await forRavi.getByRole("button", { name: /^Default/ }).click();
  await expect(
    asha.page.getByText("No friends or group members yet."),
  ).toBeVisible();
});
