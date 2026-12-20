import {
  expect,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const PASSWORD = "correct-horse-battery-1";

export async function confirmationLink(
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

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Fills in /sign-up with a fresh address and opens the confirmation link
 * from Mailpit. Where the page lands afterwards is up to the caller.
 */
export async function signUpAndConfirm(
  page: Page,
  request: APIRequestContext,
): Promise<string> {
  const suffix = uniqueSuffix();
  const email = `e2e-${suffix}@example.test`;
  await expect(page).toHaveURL(/\/sign-up$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("Check your email");
  await page.goto(await confirmationLink(request, email));
  return suffix;
}

/** Completes the four onboarding steps with a username built from `suffix`. */
export async function completeOnboarding(
  page: Page,
  displayName: string,
  suffix: string,
): Promise<string> {
  const username = `e2e_${suffix}`;
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Your name").fill(displayName);
  await page.getByLabel("Username").fill(username);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Search for your university").fill("bombay");
  await page
    .getByRole("option", { name: /Indian Institute of Technology Bombay/ })
    .click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  return username;
}

/**
 * Signs up a new account in its own browser context, confirms it through
 * Mailpit and finishes onboarding. Returns the signed-in page and username.
 */
export async function onboardedPerson(
  browser: Browser,
  request: APIRequestContext,
  displayName: string,
): Promise<{ page: Page; username: string }> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/sign-up");
  const suffix = await signUpAndConfirm(page, request);
  const username = await completeOnboarding(page, displayName, suffix);
  await expect(page).toHaveURL(/\/home$/);
  return { page, username };
}

type Person = { page: Page; username: string };

/**
 * Makes two people friends through the UI. Each step waits for its notice,
 * so the next page load always sees the saved request or friendship.
 */
export async function befriend(sender: Person, receiver: Person) {
  await sender.page.goto(`/people?u=${receiver.username}`);
  await sender.page
    .getByRole("button", { name: /^Send friend request to / })
    .click();
  await expect(sender.page.getByTestId("notice")).toHaveText(
    `Friend request sent to @${receiver.username}.`,
  );
  await receiver.page.goto("/people?tab=requests");
  await receiver.page
    .getByTestId("incoming-requests")
    .getByRole("button", { name: /^Accept request from / })
    .click();
  await expect(receiver.page.getByTestId("notice")).toHaveText(
    `You and @${sender.username} are now friends.`,
  );
}

/**
 * Opens the account menu (Task 037a, plan D8) and returns the Account
 * navigation, which holds the bell, the menu button and the menu itself.
 */
export async function openAccountMenu(page: Page) {
  const account = page.getByRole("navigation", { name: "Account" });
  await account.getByRole("button", { name: "Account menu" }).click();
  return account;
}

/** Signs out through the account menu. */
export async function signOut(page: Page) {
  const account = await openAccountMenu(page);
  await account.getByRole("button", { name: "Sign out" }).click();
}
