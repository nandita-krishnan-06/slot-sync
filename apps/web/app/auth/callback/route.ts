import { NextResponse, type NextRequest } from "next/server";
import {
  GOOGLE_INTENT_COOKIE,
  NEW_GOOGLE_ACCOUNT_PATH,
  isJustCreated,
} from "@/lib/new-account";
import { RESUME_COOKIE, resumePath } from "@/lib/resume";
import { DEFAULT_AFTER_SIGN_IN, safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * Finishes a PKCE flow (email confirmation now, Google sign-in later): Supabase
 * redirects here with a one-time `code`, which is exchanged for a session.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  let next = safeNextPath(request.nextUrl.searchParams.get("next"));
  // Email confirmation and Google sign-in cannot carry `next` through
  // Supabase, so a remembered invitation takes its place (lib/resume.ts).
  const resume = resumePath(request.cookies.get(RESUME_COOKIE)?.value);
  if (next === DEFAULT_AFTER_SIGN_IN && resume) next = resume;

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Google sign-in from the sign-in page that made a brand-new account:
      // tell the person in onboarding that no account was found.
      const fromSignIn =
        request.cookies.get(GOOGLE_INTENT_COOKIE)?.value === "sign-in";
      if (fromSignIn && isJustCreated(data?.user))
        next = NEW_GOOGLE_ACCOUNT_PATH;
      const response = NextResponse.redirect(
        new URL(next, request.nextUrl.origin),
      );
      if (fromSignIn)
        response.cookies.delete({
          name: GOOGLE_INTENT_COOKIE,
          path: "/auth/callback",
        });
      return response;
    }
  }
  return NextResponse.redirect(
    new URL("/sign-in?error=link", request.nextUrl.origin),
  );
}
