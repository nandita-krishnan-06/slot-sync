"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

export type AuthFormState = { error?: string; notice?: string };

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
    // One message for wrong password, unknown email and unconfirmed email,
    // so the form does not reveal whether an account exists.
    return {
      error:
        "Email or password is incorrect, or the email is not confirmed yet.",
    };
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
  if (error) {
    if (error.code === "weak_password")
      return { error: "Choose a stronger password." };
    if (error.status === 429)
      return { error: "Too many attempts. Please wait and try again." };
    return { error: "Sign-up is unavailable right now. Please try again." };
  }
  // Same notice whether or not the address already has an account.
  return {
    notice: "Check your email for a confirmation link to finish signing up.",
  };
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

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
