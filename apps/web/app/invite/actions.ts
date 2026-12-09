"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { acceptInvite, invitePath, normalizeToken } from "@/lib/invites";
import { RESUME_COOKIE } from "@/lib/resume";
import { getViewer } from "@/lib/session";

/** Joins the group behind an invitation, then opens the group. */
export async function joinGroupAction(formData: FormData) {
  const token = normalizeToken(formData.get("token"));
  if (!token) redirect("/groups?notice=invite_not_valid");
  const back = invitePath(token);
  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  if (viewer.state === "unavailable") redirect(`${back}?notice=unavailable`);

  const result = await acceptInvite(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    token,
  );
  // The invitation has been answered either way; stop resuming it.
  (await cookies()).delete(RESUME_COOKIE);
  if (result.ok) {
    const notice = result.value.already_member ? "already_member" : "joined";
    redirect(`/groups/${result.value.group_id}?notice=${notice}`);
  }
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  if (result.reason === "rejected" && result.code === "profile_required")
    redirect(`${back}/start?to=onboarding`);
  if (result.reason === "rejected" && result.code === "group_full")
    redirect(`${back}?notice=group_full`);
  if (result.reason === "rejected" && result.status === 404)
    redirect(`${back}?notice=invite_not_valid`);
  redirect(`${back}?notice=unavailable`);
}
