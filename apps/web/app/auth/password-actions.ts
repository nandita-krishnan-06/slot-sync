"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

const MIN_PASSWORD_LENGTH = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type PasswordFormState = {
  error?: string;
  notice?: string;
  /** Supabase emailed a code that must be entered before the change. */
  needsCode?: boolean;
};

function checkNewPassword(formData: FormData): string | { error: string } {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password !== confirm) return { error: "The two passwords don't match." };
  return password;
}

function messageFor(code: string | undefined, status: number | undefined) {
  if (code === "weak_password") return "Choose a stronger password.";
  if (code === "same_password")
    return "That is already your password. Choose a different one.";
  if (status === 429) return "Too many attempts. Please wait and try again.";
  return "Your password couldn't be saved right now. Please try again.";
}

/**
 * Sets or changes the signed-in user's password (profile page). Works for
 * Google-only accounts too, which then can also sign in with email and
 * password. With Supabase's secure password change on, a session older than
 * Supabase's recent-sign-in window must first confirm a code sent by email.
 */
export async function changePassword(
  state: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const checked = checkNewPassword(formData);
  if (typeof checked !== "string")
    return { ...checked, needsCode: state.needsCode };
  const nonce = String(formData.get("code") ?? "").trim();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/sign-in?next=/settings/account");

  const { error } = await supabase.auth.updateUser(
    nonce ? { password: checked, nonce } : { password: checked },
  );
  if (!error) return { notice: "Password saved." };

  if (error.code === "reauthentication_needed") {
    const sent = await supabase.auth.reauthenticate();
    if (sent.error) {
      console.warn("reauthenticate failed", { code: sent.error.code });
      return { error: messageFor(sent.error.code, sent.error.status) };
    }
    return {
      needsCode: true,
      notice:
        "For your security, we emailed you a code. Enter it below and save again.",
    };
  }
  if (
    error.code === "reauthentication_not_valid" ||
    error.code === "otp_expired"
  ) {
    return {
      needsCode: true,
      error:
        "That code is wrong or has expired. Check your email and try again.",
    };
  }
  console.warn("password change failed", {
    code: error.code,
    status: error.status,
  });
  return {
    error: messageFor(error.code, error.status),
    needsCode: state.needsCode,
  };
}

/**
 * Starts a password reset. The notice is the same whether or not the address
 * has an account, so the form cannot reveal who has signed up.
 */
export async function requestPasswordReset(
  _state: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  // PKCE: the code verifier is stored in a cookie now and checked in
  // /auth/recovery, so the link only works in this browser.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${publicEnv().siteUrl}/auth/recovery`,
  });
  if (error?.status === 429) {
    return { error: "Too many attempts. Please wait and try again." };
  }
  if (error) console.warn("password reset failed", { code: error.code });
  return {
    notice:
      "If an account uses that address, we've emailed a link to reset the password. Open it in this browser.",
  };
}

/** Saves a new password after a reset link signed the user in. */
export async function resetPassword(
  _state: PasswordFormState,
  formData: FormData,
): Promise<PasswordFormState> {
  const checked = checkNewPassword(formData);
  if (typeof checked !== "string") return checked;

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/sign-in?error=link");

  const { error } = await supabase.auth.updateUser({ password: checked });
  if (error) {
    console.warn("password reset save failed", { code: error.code });
    return { error: messageFor(error.code, error.status) };
  }
  redirect("/home");
}
