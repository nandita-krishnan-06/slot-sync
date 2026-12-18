"use server";

import { redirect } from "next/navigation";
import { deleteAccount } from "@/lib/account";
import { publicEnv } from "@/lib/env";
import { getViewer } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/settings/account";

/**
 * Deletes the signed-in person's account (Task 039). The API deletes the
 * Supabase Auth user and all their data; this then clears the session
 * cookies on this device and lands on Sign in.
 */
export async function deleteAccountAction(formData: FormData) {
  const typed = formData.get("confirm_username");
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect(`/sign-in?next=${PAGE}`);
  if (viewer.state !== "ready") redirect(`${PAGE}?notice=unavailable`);
  if (typeof typed !== "string" || typed.trim() === "")
    redirect(`${PAGE}?notice=mismatch`);

  const result = await deleteAccount(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    typed,
  );
  if (!result.ok) {
    if (result.reason === "unauthorized") redirect(`/sign-in?next=${PAGE}`);
    if (result.reason === "rejected") {
      if (result.code === "profile_required") redirect("/onboarding");
      if (result.code === "confirmation_mismatch")
        redirect(`${PAGE}?notice=mismatch`);
    }
    redirect(`${PAGE}?notice=unavailable`);
  }

  // The Auth user and its sessions are gone; only this device's cookies
  // remain. "local" skips revoking other sessions, which no longer exist.
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/sign-in?deleted=1");
}
