/**
 * "No account found" for Google sign-in (Task 036, 2026-12-17). Google
 * sign-in creates an account when none exists, so a person who meant to
 * sign in with an existing account but picked another Google account would
 * land in onboarding without knowing why. When that happens from the
 * sign-in page, onboarding says so.
 */
export const GOOGLE_INTENT_COOKIE = "slotsync_google_intent";
export const NEW_GOOGLE_ACCOUNT_PATH = "/onboarding?new=google";

/** Supabase created this user moments ago (this sign-in made it). */
export function isJustCreated(
  user: { created_at?: string | null } | null | undefined,
  now: number = Date.now(),
): boolean {
  const created = Date.parse(user?.created_at ?? "");
  return Number.isFinite(created) && now - created < 2 * 60_000;
}
