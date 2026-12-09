/**
 * Messages shown on /people after an action. The page reads `notice` and
 * `who` from its URL, so only these known codes are ever rendered.
 */
export const NOTICES = {
  sent: {
    tone: "success",
    text: (who: string) => `Friend request sent to @${who}.`,
  },
  accepted: {
    tone: "success",
    text: (who: string) => `You and @${who} are now friends.`,
  },
  declined: {
    tone: "success",
    text: (who: string) => `Request from @${who} declined.`,
  },
  cancelled: {
    tone: "success",
    text: (who: string) => `Request to @${who} cancelled.`,
  },
  removed: {
    tone: "success",
    text: (who: string) => `You and @${who} are no longer friends.`,
  },
  friendship_not_found: {
    tone: "info",
    text: (who: string) => `You and @${who} are not friends.`,
  },
  blocked: {
    tone: "success",
    text: (who: string) =>
      `You blocked @${who}. They are not told, and they can no longer find you.`,
  },
  unblocked: {
    tone: "success",
    text: (who: string) =>
      `You unblocked @${who}. You are not friends; either of you can send a new request.`,
  },
  you_blocked: {
    tone: "error",
    text: (who: string) => `You have blocked @${who}. Unblock them first.`,
  },
  self_block: { tone: "error", text: () => "You cannot block yourself." },
  block_not_found: {
    tone: "info",
    text: () => "That person is not on your blocked list.",
  },
  request_exists: {
    tone: "info",
    text: (who: string) => `You have already sent @${who} a request.`,
  },
  incoming_request_exists: {
    tone: "info",
    text: (who: string) =>
      `@${who} has already sent you a request. You can accept it below.`,
  },
  already_friends: {
    tone: "info",
    text: (who: string) => `You and @${who} are already friends.`,
  },
  pending_limit_reached: {
    tone: "error",
    text: () =>
      "You have 50 requests waiting for an answer. Cancel some before sending more.",
  },
  request_not_found: {
    tone: "info",
    text: () =>
      "That request is no longer waiting. The list below is up to date.",
  },
  person_not_found: {
    tone: "error",
    text: () => "No one has that username.",
  },
  self_request: { tone: "error", text: () => "That is your own username." },
  link_created: {
    tone: "success",
    text: () =>
      "Your new invitation link is ready. Any older link no longer works.",
  },
  link_withdrawn: {
    tone: "success",
    text: () => "Your invitation link was withdrawn. Nobody can use it now.",
  },
  invalid_preset: {
    tone: "error",
    text: () => "Choose one of the offered expiry options.",
  },
  unavailable: {
    tone: "error",
    text: () => "We couldn't reach SlotSync. Please try again.",
  },
} as const satisfies Record<
  string,
  { tone: "success" | "info" | "error"; text: (who: string) => string }
>;

export type NoticeCode = keyof typeof NOTICES;

export function isNoticeCode(value: unknown): value is NoticeCode {
  return typeof value === "string" && Object.hasOwn(NOTICES, value);
}
