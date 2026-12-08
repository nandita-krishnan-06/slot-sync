import { expect, test, type APIRequestContext } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const PASSWORD = "correct-horse-battery-1";

async function confirmationLink(
  request: APIRequestContext,
  email: string,
  subject = "",
): Promise<string> {
  // Mailpit is Supabase's local SMTP catcher; poll until the email arrives.
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await request.get(`${MAILPIT}/api/v1/search`, {
      params: {
        query: subject ? `to:"${email}" subject:"${subject}"` : `to:"${email}"`,
      },
    });
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (messages?.length) {
      const message = await request.get(
        `${MAILPIT}/api/v1/message/${messages[0].ID}`,
      );
      const { Text, HTML } = (await message.json()) as {
        Text: string;
        HTML: string;
      };
      const match = `${Text}\n${HTML}`.match(
        /https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+/,
      );
      if (match) return match[0].replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`No confirmation email for ${email}`);
}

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
    .getByRole("radio", { name: /Indian Institute of Technology Bombay/ })
    .check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel(/Expected graduation year/).fill("2027");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText(/full academic timetable/)).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  // The saved profile appears on Home, and onboarding is closed.
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("username")).toHaveText(`@${username}`);
  await expect(
    page.getByText("Indian Institute of Technology Bombay"),
  ).toBeVisible();
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/home$/);

  // Sign out, and Home is protected again.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fhome$/);

  // Sign back in with the keyboard alone and get the same profile.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Password").press("Enter");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("username")).toHaveText(`@${username}`);

  // Edit the profile; the change persists and the username stays.
  await page.getByRole("link", { name: "View or edit your profile" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.getByLabel("Department").fill("Computer Science");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Department")).toHaveValue("Computer Science");
  await expect(page.getByTestId("username")).toHaveText(`@${username}`);

  // Change the password on the profile page, then sign in with it.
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
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(changed);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home$/);

  // Forgot password: the emailed link opens a page to choose a new one.
  await page.getByRole("button", { name: "Sign out" }).click();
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
  await page.getByRole("button", { name: "Sign out" }).click();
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
