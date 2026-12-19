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
export const getAccessToken = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  // getClaims() verifies the token signature; never trust getSession() alone.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return null;
  // Only after verification: read the raw token to forward to the API.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token ?? null;
});

export const getViewer = cache(async (): Promise<Viewer> => {
  const accessToken = await getAccessToken();
  if (!accessToken) return { state: "signed-out" };
  const result = await fetchMe(publicEnv().apiBaseUrl, accessToken);
  if (!result.ok) {
    return result.reason === "unauthorized"
      ? { state: "signed-out" }
      : { state: "unavailable" };
  }
  return { state: "ready", me: result.me, accessToken };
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

/**
 * requireProfile() plus the page's own API calls, started at the same time
 * instead of after it (Task 036g). Each API call costs hundreds of
 * milliseconds in production, so waiting for /me first made every page
 * pay for two calls in a row. `load` gets only the verified access token;
 * its result is dropped unless the visitor is signed in with a profile, and
 * FastAPI checks the token on every call anyway.
 */
export async function requireProfileAnd<T>(
  path: string,
  load: (accessToken: string) => Promise<T>,
): Promise<
  | { state: "ready"; gate: Extract<ProfileGate, { state: "ready" }>; data: T }
  | {
      state: "unavailable";
      gate: Extract<ProfileGate, { state: "unavailable" }>;
      data: null;
    }
> {
  const token = await getAccessToken();
  const early = token ? load(token) : null;
  // If the gate redirects, nobody awaits `early`: keep its failure quiet.
  early?.catch(() => undefined);
  const gate = await requireProfile(path);
  if (gate.state === "unavailable")
    return { state: "unavailable", gate, data: null };
  // A ready gate means the token was there; load now if it wasn't earlier.
  return {
    state: "ready",
    gate,
    data: await (early ?? load(gate.accessToken)),
  };
}
