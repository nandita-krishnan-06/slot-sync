"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { lookupAccount } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import {
  GOOGLE_INTENT_COOKIE,
  NEW_GOOGLE_ACCOUNT_PATH,
  isJustCreated,
} from "@/lib/new-account";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = {
  error?: string;
  notice?: string;
  /** A follow-up link shown under the message, such as "Create an account". */
  link?: { href: "/sign-in" | "/sign-up"; label: string };
};

const SIGN_UP_NOTICE =
  "Check your email for a confirmation link to finish signing up. If you already have an account, sign in instead, with Google if that is how you signed up.";
const SIGN_IN_ERROR =
  "Email or password is incorrect, or the email is not confirmed yet. If you signed up with Google, use Continue with Google.";

// The owner chose (2026-12-17) to say plainly when no account uses an email,
// accepting that this reveals who has signed up. The API rate-limits lookups.
const NO_ACCOUNT_ERROR =
  "We couldn't find a SlotSync account for this email. Check the spelling, or create an account. If you just signed up, confirm your email first.";
const WRONG_PASSWORD_ERROR =
  "That password is incorrect. If you signed up with Google, use Continue with Google, or set a password on your Profile page first.";
const ACCOUNT_EXISTS_ERROR =
  "An account already uses this email. Sign in instead, with Google if that is how you signed up.";

const MIN_PASSWORD_LENGTH = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readCredentials(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  return { email, password };
}

export async function signIn(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const { email, password } = readCredentials(formData);
  if (!EMAIL.test(email) || password.length === 0) {
    return { error: "Enter your email address and password." };
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code !== "invalid_credentials") return { error: SIGN_IN_ERROR };
    // Supabase gives the same error for an unknown email and a wrong
    // password, so ask the API which one it is. If the API cannot answer
    // (asleep, rate limit), keep the general message.
    const found = await lookupAccount(publicEnv().apiBaseUrl, email);
    if (found === "missing")
      return {
        error: NO_ACCOUNT_ERROR,
        link: { href: "/sign-up", label: "Create an account" },
      };
    if (found === "exists") return { error: WRONG_PASSWORD_ERROR };
    return { error: SIGN_IN_ERROR };
  }
  redirect(safeNextPath(formData.get("next")));
}

export async function signUp(
  _state: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const { email, password } = readCredentials(formData);
  if (!EMAIL.test(email)) {
    return { error: "Enter a valid email address." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${publicEnv().siteUrl}/auth/callback` },
  });
  if (error && error.code !== "user_already_exists") {
    // Log the reason (never the email or password) so failures can be traced.
    console.warn("sign-up failed", { code: error.code, status: error.status });
    if (error.code === "weak_password")
      return { error: "Choose a stronger password." };
    if (error.status === 429)
      return { error: "Too many attempts. Please wait and try again." };
    return { error: "Sign-up is unavailable right now. Please try again." };
  }
  // With email confirmation on, Supabase answers a sign-up for a taken
  // address with a user that has no identities instead of an error.
  const taken =
    error?.code === "user_already_exists" ||
    (data?.user != null && (data.user.identities?.length ?? 0) === 0);
  if (taken)
    return {
      error: ACCOUNT_EXISTS_ERROR,
      link: { href: "/sign-in", label: "Sign in" },
    };
  return { notice: SIGN_UP_NOTICE };
}

export async function signInWithGoogle(formData?: FormData): Promise<void> {
  // Remember, for /auth/callback, that this started on the sign-in page.
  const store = await cookies();
  if (formData?.get("intent") === "sign-in") {
    store.set(GOOGLE_INTENT_COOKIE, "sign-in", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/auth/callback",
      maxAge: 600,
    });
  } else {
    store.delete(GOOGLE_INTENT_COOKIE);
  }
  const supabase = await createClient();
  // PKCE: the code verifier is stored in a cookie here and checked in
  // /auth/callback, so the returned code is useless to anyone else.
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${publicEnv().siteUrl}/auth/callback` },
  });
  if (error || !data.url) {
    redirect("/sign-in?error=google");
  }
  redirect(data.url);
}

export type IdTokenResult = { ok: true; next: string } | { ok: false };

/**
 * Finishes Google's own sign-in button (google-button.tsx): Google hands the
 * browser a signed ID token, and Supabase checks its signature, audience
 * and nonce before starting a session. `nonce` is the raw value whose hash
 * Google put in the token, so a token copied from elsewhere is refused.
 */
export async function signInWithGoogleIdToken(
  credential: unknown,
  nonce: unknown,
  next: unknown,
  intent?: unknown,
): Promise<IdTokenResult> {
  if (typeof credential !== "string" || typeof nonce !== "string") {
    return { ok: false };
  }
  if (credential.length > 8192 || nonce.length > 128) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: credential,
    nonce,
  });
  if (error) {
    console.warn("google id token sign-in failed", { code: error.code });
    return { ok: false };
  }
  if (intent === "sign-in" && isJustCreated(data?.user)) {
    return { ok: true, next: NEW_GOOGLE_ACCOUNT_PATH };
  }
  return { ok: true, next: safeNextPath(next) };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
