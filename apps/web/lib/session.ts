import { redirect } from "next/navigation";
import { cache } from "react";
import { fetchMe, type Me, type Profile } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type Viewer =
  | { state: "signed-out" }
  | { state: "unavailable" }
  | { state: "ready"; me: Me; accessToken: string };

/**
 * The signed-in person for this request, verified twice: by getClaims() here
 * (signature check) and by FastAPI when /me is called. cache() makes every
 * caller in one request share a single lookup.
 */
export const getViewer = cache(async (): Promise<Viewer> => {
  const supabase = await createClient();
  // getClaims() verifies the token signature; never trust getSession() alone.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { state: "signed-out" };
  // Only after verification: read the raw token to forward to the API.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return { state: "signed-out" };
  const result = await fetchMe(publicEnv().apiBaseUrl, session.access_token);
  if (!result.ok) {
    return result.reason === "unauthorized"
      ? { state: "signed-out" }
      : { state: "unavailable" };
  }
  return { state: "ready", me: result.me, accessToken: session.access_token };
});

export type ProfileGate =
  | { state: "unavailable" }
  | { state: "ready"; me: Me; profile: Profile; accessToken: string };

/**
 * For pages that need finished onboarding. Signed-out visitors go to sign-in
 * and people without a profile go to onboarding. Call it in every protected
 * page (not only a layout, which Next.js does not re-run on client
 * navigation). FastAPI enforces the same rule for data, so this is a
 * convenience for people, not the security boundary.
 */
export async function requireProfile(path: string): Promise<ProfileGate> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") {
    redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  }
  if (viewer.state === "unavailable") return { state: "unavailable" };
  if (!viewer.me.profile) redirect("/onboarding");
  return {
    state: "ready",
    me: viewer.me,
    profile: viewer.me.profile,
    accessToken: viewer.accessToken,
  };
}
