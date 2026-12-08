import { expect, test, type APIRequestContext } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const PASSWORD = "correct-horse-battery-1";

async function confirmationLink(
  request: APIRequestContext,
  email: string,
): Promise<string> {
  // Mailpit is Supabase's local SMTP catcher; poll until the email arrives.
  for (let attempt = 0; attempt < 30; attempt++) {
    const search = await request.get(`${MAILPIT}/api/v1/search`, {
      params: { query: `to:"${email}"` },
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

test("sign up, confirm, reach Home, sign out, and sign back in", async ({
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

  // Confirming the email signs the student in and lands on Home.
  await page.goto(await confirmationLink(request, email));
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("user-email")).toHaveText(email);
  const accountId = await page.getByTestId("account-id").textContent();
  expect(accountId).toMatch(/^[0-9a-f-]{36}$/);

  // Sign out, and Home is protected again.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fhome$/);

  // Sign back in with the keyboard alone and get the same account.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Password").press("Enter");
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId("account-id")).toHaveText(accountId ?? "");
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
