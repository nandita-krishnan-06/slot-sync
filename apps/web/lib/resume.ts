/**
 * Remembers an invitation while a new person signs up, confirms their email
 * and finishes onboarding, so they land back on it (AC-02).
 *
 * The sign-in page already carries `?next=`, but email confirmation and
 * Google sign-in leave through Supabase, whose redirect allow-list holds
 * exact URLs only. So /invite/<token>/start also stores the invite path in
 * a short-lived, HTTP-only, same-site cookie, read back by /auth/callback
 * and by onboarding. Only an invitation path is ever stored or followed, so
 * the cookie cannot become an open redirect.
 */
export const RESUME_COOKIE = "slotsync_resume";
export const RESUME_MAX_AGE_SECONDS = 60 * 60 * 24;

const INVITE_PATH = /^\/invite\/[A-Za-z0-9_-]{22}$/;

export function resumePath(value: unknown): string | null {
  return typeof value === "string" && INVITE_PATH.test(value) ? value : null;
}

export const RESUME_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: RESUME_MAX_AGE_SECONDS,
} as const;
