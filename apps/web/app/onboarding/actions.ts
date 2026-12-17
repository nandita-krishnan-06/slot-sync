"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  createProfile,
  searchUniversities,
  type ProfileCreate,
  type ProfileField,
  type University,
} from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { RESUME_COOKIE, resumePath } from "@/lib/resume";
import { getViewer } from "@/lib/session";

export type UniversitySearch =
  | { ok: true; universities: University[] }
  | { ok: false };

/** The whole university list (about 200 rows) for the picker, which
 *  filters it in the browser as the student types (Task 036a). Runs on the
 *  server, so the access token never has to be handed to browser code. */
export async function findUniversities(): Promise<UniversitySearch> {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return { ok: false };
  const result = await searchUniversities(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    "",
    fetch,
    500,
  );
  return result.ok
    ? { ok: true, universities: result.universities }
    : { ok: false };
}

export type FinishResult =
  | { ok: false; error: string }
  | { ok: false; fieldErrors: Partial<Record<ProfileField, string>> };

const KEYS = [
  "display_name",
  "username",
  "university_id",
  "custom_university",
  "degree",
  "department",
  "graduation_year",
] as const;

/**
 * Where a newly set-up person goes next: back to the invitation that brought
 * them here, if one is remembered (lib/resume.ts), otherwise Home.
 */
async function afterOnboarding(): Promise<string> {
  const store = await cookies();
  const resume = resumePath(store.get(RESUME_COOKIE)?.value);
  if (resume) return resume;
  store.delete(RESUME_COOKIE);
  return "/home";
}

/** Sends the finished wizard to the API in one request, then opens Home. */
export async function finishOnboarding(input: unknown): Promise<FinishResult> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect("/sign-in?next=/onboarding");
  if (viewer.state === "unavailable") {
    return {
      ok: false,
      error: "We couldn't reach SlotSync. Please try again.",
    };
  }
  // The browser is untrusted: forward only known fields. The API validates
  // every value and derives whose profile it is from the token, never the body.
  const source = (typeof input === "object" && input) || {};
  const body = Object.fromEntries(
    KEYS.map((key) => [key, (source as Record<string, unknown>)[key] ?? null]),
  ) as ProfileCreate;

  const result = await createProfile(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    body,
  );
  if (result.ok || result.reason === "exists")
    redirect(await afterOnboarding());
  if (result.reason === "unauthorized") redirect("/sign-in?next=/onboarding");
  if (result.reason === "invalid") {
    return { ok: false, fieldErrors: result.fieldErrors };
  }
  return {
    ok: false,
    error: "Your profile couldn't be saved right now. Please try again.",
  };
}
