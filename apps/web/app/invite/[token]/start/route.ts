import { NextResponse, type NextRequest } from "next/server";
import { invitePath, normalizeToken } from "@/lib/invites";
import { RESUME_COOKIE, RESUME_COOKIE_OPTIONS } from "@/lib/resume";

const DESTINATIONS = {
  "sign-in": (path: string) => `/sign-in?next=${encodeURIComponent(path)}`,
  "sign-up": () => "/sign-up",
  onboarding: () => "/onboarding",
} as const;

/**
 * Remembers this invitation in a short-lived cookie, then continues to
 * sign-in, sign-up or onboarding. Afterwards /auth/callback and onboarding
 * return the person to the invitation (see lib/resume.ts). Nothing about
 * the invitation is checked or revealed here.
 */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/invite/[token]/start">,
) {
  const { token: raw } = await ctx.params;
  const token = normalizeToken(raw);
  const origin = request.nextUrl.origin;
  if (!token) return NextResponse.redirect(new URL("/sign-in", origin));

  const to = request.nextUrl.searchParams.get("to");
  const destination = Object.hasOwn(DESTINATIONS, to ?? "")
    ? DESTINATIONS[to as keyof typeof DESTINATIONS]
    : DESTINATIONS["sign-in"];
  const path = invitePath(token);
  const response = NextResponse.redirect(new URL(destination(path), origin));
  response.cookies.set(RESUME_COOKIE, path, RESUME_COOKIE_OPTIONS);
  return response;
}
