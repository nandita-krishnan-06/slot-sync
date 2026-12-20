"use server";

import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  createGroup,
  deleteGroup,
  GROUP_NAME_MAX,
  leaveGroup,
  normalizeGroupId,
  removeMember,
  renameGroup,
  transferOwnership,
} from "@/lib/groups";
import {
  createGroupInvite,
  parseExpiresIn,
  parseMaxUses,
  revokeGroupInvite,
} from "@/lib/invites";
import { normalizeUsername, type Result } from "@/lib/people";
import { getViewer } from "@/lib/session";
import { isGroupNoticeCode, type GroupNoticeCode } from "./notices";

/**
 * Server actions for groups. Each forwards the signed-in person's own access
 * token to FastAPI, which decides everything (membership, owner-only rules),
 * then redirects with a notice code. The token never reaches the browser.
 */

async function token(back: string): Promise<string | null> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  return viewer.state === "ready" ? viewer.accessToken : null;
}

function noticeFor(
  result: Result<unknown>,
  back: string,
  invalid: GroupNoticeCode = "invalid_name",
): GroupNoticeCode {
  if (result.ok) throw new Error("noticeFor expects a failure");
  if (result.reason === "unauthorized")
    redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  if (result.reason === "rejected" && result.code === "profile_required")
    redirect("/onboarding");
  if (result.reason === "rejected" && result.status === 422) return invalid;
  if (result.reason === "rejected" && isGroupNoticeCode(result.code))
    return result.code;
  return "unavailable";
}

function readName(formData: FormData): string | null {
  const raw = formData.get("name");
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name.length >= 1 && name.length <= GROUP_NAME_MAX ? name : null;
}

const to = (path: string, notice: GroupNoticeCode) =>
  `${path}${path.includes("?") ? "&" : "?"}notice=${notice}`;

export async function createGroupAction(formData: FormData) {
  const name = readName(formData);
  // Failures reopen the New group dialog with the reason inside it.
  const back = "/groups?new=1";
  if (!name) redirect(to(back, "invalid_name"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await createGroup(publicEnv().apiBaseUrl, accessToken, name);
  if (!result.ok) redirect(to(back, noticeFor(result, back)));
  redirect(to(`/groups/${result.value.id}`, "created"));
}

export async function renameGroupAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const name = readName(formData);
  if (!name) redirect(to(`${back}?edit=name`, "invalid_name"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await renameGroup(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    name,
  );
  redirect(to(back, result.ok ? "renamed" : noticeFor(result, back)));
}

export async function deleteGroupAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await deleteGroup(publicEnv().apiBaseUrl, accessToken, id);
  if (!result.ok) redirect(to(back, noticeFor(result, back)));
  redirect(to("/groups", "deleted"));
}

export async function leaveGroupAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await leaveGroup(publicEnv().apiBaseUrl, accessToken, id);
  if (!result.ok) redirect(to(back, noticeFor(result, back)));
  redirect(to("/groups", "left"));
}

export async function createInviteAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const expiresIn = parseExpiresIn(formData.get("expires_in"));
  const maxUses = parseMaxUses(formData.get("max_uses"));
  if (!expiresIn || maxUses === undefined) redirect(to(back, "invalid_preset"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await createGroupInvite(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    { expires_in: expiresIn, max_uses: maxUses },
  );
  redirect(
    to(
      back,
      result.ok ? "link_created" : noticeFor(result, back, "invalid_preset"),
    ),
  );
}

export async function revokeInviteAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  const invite = normalizeGroupId(formData.get("invite"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  if (!invite) redirect(to(back, "invite_not_found"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await revokeGroupInvite(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    invite,
  );
  redirect(to(back, result.ok ? "link_revoked" : noticeFor(result, back)));
}

export async function transferOwnershipAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const username = normalizeUsername(formData.get("username"));
  if (!username) redirect(to(back, "member_not_found"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await transferOwnership(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    username,
  );
  redirect(to(back, result.ok ? "transferred" : noticeFor(result, back)));
}

export async function removeMemberAction(formData: FormData) {
  const id = normalizeGroupId(formData.get("group"));
  if (!id) redirect(to("/groups", "group_not_found"));
  const back = `/groups/${id}`;
  const username = normalizeUsername(formData.get("username"));
  if (!username) redirect(to(back, "member_not_found"));
  const accessToken = await token(back);
  if (!accessToken) redirect(to(back, "unavailable"));
  const result = await removeMember(
    publicEnv().apiBaseUrl,
    accessToken,
    id,
    username,
  );
  redirect(to(back, result.ok ? "removed" : noticeFor(result, back)));
}
