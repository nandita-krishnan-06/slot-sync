"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { publicEnv } from "@/lib/env";
import {
  acceptFriendRequest,
  blockPerson,
  cancelFriendRequest,
  declineFriendRequest,
  normalizeUsername,
  removeFriend,
  sendFriendRequest,
  unblockPerson,
  type Result,
} from "@/lib/people";
import {
  parsePersonalExpiresIn,
  replacePersonalLink,
  withdrawPersonalLink,
} from "@/lib/invites";
import { getViewer } from "@/lib/session";
import { isNoticeCode, type NoticeCode } from "./notices";

type Call = (
  api: string,
  token: string,
  username: string,
) => Promise<Result<unknown>>;

/**
 * Runs one friend-request action for the signed-in person, then returns to
 * /people with a notice. The API decides everything; this only forwards the
 * username and the person's own access token, which never reaches the browser.
 */
async function act(
  formData: FormData,
  call: Call,
  success: NoticeCode,
): Promise<never> {
  const username = normalizeUsername(formData.get("username"));
  const from = formData.get("from");
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect("/sign-in?next=/people");

  let notice: NoticeCode = "person_not_found";
  if (viewer.state === "unavailable") {
    notice = "unavailable";
  } else if (username) {
    const result = await call(
      publicEnv().apiBaseUrl,
      viewer.accessToken,
      username,
    );
    if (result.ok) notice = success;
    else if (result.reason === "unauthorized")
      redirect("/sign-in?next=/people");
    else if (result.reason === "rejected" && result.code === "profile_required")
      redirect("/onboarding");
    else if (result.reason === "rejected" && isNoticeCode(result.code))
      notice = result.code;
    else notice = "unavailable";
  }

  const params = new URLSearchParams({ notice });
  if (!username) redirect(`/people?${params}`);
  params.set("who", username);
  // Return to where the action started: a person's page, the search result
  // on /people, the request lists, or the notifications page.
  if (from === "person") redirect(`/people/${username}?${params}`);
  if (from === "notifications") {
    // Answering marks the notification read: re-render the header's count.
    revalidatePath("/notifications");
    redirect(`/notifications?${params}`);
  }
  if (from === "search") params.set("u", username);
  if (from === "requests") params.set("tab", "requests");
  if (from === "panel") params.set("person", username);
  redirect(`/people?${params}`);
}

export async function sendRequestAction(formData: FormData) {
  return act(formData, sendFriendRequest, "sent");
}

export async function acceptRequestAction(formData: FormData) {
  return act(formData, acceptFriendRequest, "accepted");
}

export async function declineRequestAction(formData: FormData) {
  return act(formData, declineFriendRequest, "declined");
}

export async function cancelRequestAction(formData: FormData) {
  return act(formData, cancelFriendRequest, "cancelled");
}

export async function removeFriendAction(formData: FormData) {
  return act(formData, removeFriend, "removed");
}

export async function blockAction(formData: FormData) {
  return act(formData, blockPerson, "blocked");
}

export async function unblockAction(formData: FormData) {
  return act(formData, unblockPerson, "unblocked");
}

async function personalLink(
  call: (api: string, token: string) => Promise<Result<unknown>>,
  success: NoticeCode,
): Promise<never> {
  const viewer = await getViewer();
  if (viewer.state === "signed-out") redirect("/sign-in?next=/people");
  let notice: NoticeCode = "unavailable";
  if (viewer.state === "ready") {
    const result = await call(publicEnv().apiBaseUrl, viewer.accessToken);
    if (result.ok) notice = success;
    else if (result.reason === "unauthorized")
      redirect("/sign-in?next=/people");
    else if (result.reason === "rejected" && result.code === "profile_required")
      redirect("/onboarding");
    else if (result.reason === "rejected" && result.status === 422)
      notice = "invalid_preset";
  }
  redirect(`/people?invite=1&notice=${notice}`);
}

/** Makes a new personal invitation link; the old one stops working. */
export async function replacePersonalLinkAction(formData: FormData) {
  const expiresIn = parsePersonalExpiresIn(formData.get("expires_in"));
  if (expiresIn === undefined)
    redirect("/people?invite=1&notice=invalid_preset");
  return personalLink(
    (api, token) => replacePersonalLink(api, token, { expires_in: expiresIn }),
    "link_created",
  );
}

export async function withdrawPersonalLinkAction() {
  return personalLink(withdrawPersonalLink, "link_withdrawn");
}
