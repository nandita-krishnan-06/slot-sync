import { expect, test, type Page } from "@playwright/test";
import {
  confirmationLink,
  openAccountMenu,
  PASSWORD,
  signOut,
} from "./helpers";

// AC-01 for email and password sign-up (Google sign-in cannot be automated
// and is verified by hand). Duplicate usernames and unlisted universities
// are covered in app/onboarding/wizard.test.tsx and test_profile_api.py;
// People without a timetable in people.spec.ts.
test("sign up, confirm, onboard, reach Home, sign out, sign back in, edit profile", async ({
  page,
  request,
}) => {
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;

  // Signed-out visitors cannot reach Home.
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fhome$/);

  // Sign up with the keyboard-reachable form.
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your email");

  // Unconfirmed accounts cannot sign in.
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("status")).toContainText(
    "incorrect, or the email is not confirmed",
  );

  // Confirming the email signs the student in. Without a profile, Home
  // and the profile page send them to onboarding.
  await page.goto(await confirmationLink(request, email));
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/onboarding$/);

  // Complete the onboarding wizard.
  const username = `e2e_${Date.now().toString(36)}`;
  await expect(page.getByText("Step 1 of 4")).toBeVisible();
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Username").fill(username.toUpperCase());
  await page.getByRole("button", { name: "Next" }).click();
  await expect(
    page.getByRole("heading", { name: "Your university" }),
  ).toBeFocused();
  await page.getByLabel("Search for your university").fill("bombay");
  await page
    .getByRole("option", { name: /Indian Institute of Technology Bombay/ })
    .click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel(/Expected graduation year/).fill("2027");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/full academic timetable/)).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  // The saved profile appears on Home, and onboarding is closed.
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("home-headline")).toBeVisible();
  await expectSignedInAs(page, username);
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/home$/);

  // Sign out, and Home is protected again.
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fhome$/);

  // Sign back in with the keyboard alone and get the same profile.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Password").press("Enter");
  await expect(page).toHaveURL(/\/home$/);
  await expectSignedInAs(page, username);

  // Edit the profile; the change persists and the username stays.
  const account = await openAccountMenu(page);
  await account.getByRole("link", { name: "Profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByTestId("username")).toHaveText(`@${username}`);
  await page.getByRole("link", { name: "Edit profile" }).click();
  await expect(page.getByLabel("Search for your university")).toHaveValue(
    /Indian Institute of Technology Bombay/,
  );
  await page.getByLabel("Department").fill("Computer Science");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Department")).toHaveValue("Computer Science");
  await expect(page.getByTestId("username")).toHaveText(`@${username}`);

  // Change the password in Settings, Account, then sign in with it.
  await page.goto("/settings");
  await page.getByRole("link", { name: /^Account/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  const changed = "correct-horse-battery-2";
  const passwordSection = page.getByRole("region", {
    name: "Set or change password",
  });
  await passwordSection
    .getByLabel("New password", { exact: true })
    .fill(changed);
  await passwordSection.getByLabel("Confirm new password").fill(changed);
  await passwordSection.getByRole("button", { name: "Save password" }).click();
  await expect(passwordSection.getByText("Password saved.")).toBeVisible();
  await page.goto("/home");
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(changed);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);

  // Forgot password: the emailed link opens a page to choose a new one.
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  // Wait for the client-side navigation, or the fill lands on sign-in's field.
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(
    page.getByRole("heading", { name: "Reset your password" }),
  ).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText(
    "If an account uses that address",
  );
  await page.goto(await confirmationLink(request, email, "Reset"));
  await expect(page).toHaveURL(/\/reset-password$/);
  const reset = "correct-horse-battery-3";
  await page.getByLabel("New password", { exact: true }).fill(reset);
  await page.getByLabel("Confirm new password").fill(reset);
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await signOut(page);
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(reset);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test("an open redirect in next is ignored", async ({ page }) => {
  await page.goto("/sign-in?next=https://evil.example/");
  await expect(page.locator('input[name="next"]')).toHaveValue("/home");
});

test("Google sign-in starts a PKCE flow that returns to /auth/callback", async ({
  page,
}) => {
  // Automated tests cannot sign in to Google; stop at Google's door and check
  // what Supabase sent there.
  const googleRequest = page.waitForRequest((req) =>
    req.url().startsWith("https://accounts.google.com/"),
  );
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();

  const url = new URL((await googleRequest).url());
  expect(url.searchParams.get("redirect_uri")).toBe(
    "http://127.0.0.1:54321/auth/v1/callback",
  );
  expect(url.searchParams.get("client_id")).toBeTruthy();
  // Supabase keeps the PKCE challenge and our redirect target in its own state.
  expect(url.searchParams.get("state")).toBeTruthy();
});

/** Home's account menu names the signed-in person (Task 037c). */
async function expectSignedInAs(page: Page, username: string) {
  const account = await openAccountMenu(page);
  await expect(account.getByText(`@${username}`)).toBeVisible();
  await page.keyboard.press("Escape");
}
