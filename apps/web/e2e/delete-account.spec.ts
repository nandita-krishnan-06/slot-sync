import { expect, test } from "@playwright/test";
import { completeOnboarding, PASSWORD, signUpAndConfirm } from "./helpers";

// Task 039 (AC-37): a student deletes their own account from Profile > Account.
test("a student deletes their account and can no longer sign in", async ({
  page,
  request,
}) => {
  await page.goto("/sign-up");
  const suffix = await signUpAndConfirm(page, request);
  const email = `e2e-${suffix}@example.test`;
  const username = await completeOnboarding(page, "Dana Delete", suffix);
  await expect(page).toHaveURL(/\/home$/);

  // A group with nobody else in it is deleted with the account.
  await page.goto("/groups");
  await page.getByLabel("Group name").fill("Solo study");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("notice")).toContainText(
    "You created Solo study.",
  );

  await page.goto("/profile");
  await page.getByRole("link", { name: "Delete your account" }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByTestId("consequences")).toContainText(
    "Solo study has no other members, so it will be deleted.",
  );

  // A wrong username deletes nothing.
  const confirm = page.getByLabel(
    `Type your username, ${username}, to confirm`,
  );
  await confirm.fill("someone_else");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByTestId("notice")).toContainText(
    "That isn't your username",
  );

  await page
    .getByLabel(`Type your username, ${username}, to confirm`)
    .fill(username);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/sign-in\?deleted=1$/);
  await expect(page.getByTestId("notice")).toHaveText(
    "Your account and all its data were deleted.",
  );

  // Signed out, and the account no longer exists.
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "We couldn't find a SlotSync account for this email.",
  );
});
