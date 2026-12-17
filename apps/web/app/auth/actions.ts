"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = { error?: string; notice?: string };

const SIGN_UP_NOTICE =
  "Check your email for a confirmation link to finish signing up. If you already have an account, sign in instead, with Google if that is how you signed up.";
const SIGN_IN_ERROR =
  "Email or password is incorrect, or the email is not confirmed yet. If you signed up with Google, use Continue with Google.";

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
    // One message for wrong password, unknown email, unconfirmed email and
    // Google-only accounts (which have no password),
    // so the form does not reveal whether an account exists.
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
  const { error } = await supabase.auth.signUp({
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
  // Same notice whether or not the address already has an account, including
  // when Supabase reports user_already_exists (for example an account created
  // with Google), so the form cannot be used to check who has signed up.
  return { notice: SIGN_UP_NOTICE };
}

export async function signInWithGoogle(): Promise<void> {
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
): Promise<IdTokenResult> {
  if (typeof credential !== "string" || typeof nonce !== "string") {
    return { ok: false };
  }
  if (credential.length > 8192 || nonce.length > 128) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: credential,
    nonce,
  });
  if (error) {
    console.warn("google id token sign-in failed", { code: error.code });
    return { ok: false };
  }
  return { ok: true, next: safeNextPath(next) };
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
