/**
 * Messages shown on the group pages after an action. Pages read `notice`
 * from the URL, so only these known codes are ever rendered. `name` is the
 * group name when the page knows it.
 */
export const GROUP_NOTICES = {
  created: {
    tone: "success",
    text: (name: string) =>
      `You created ${name}. Inviting people by link arrives in the next update.`,
  },
  renamed: {
    tone: "success",
    text: (name: string) => `Group renamed to ${name}.`,
  },
  deleted: {
    tone: "success",
    text: () => "Group deleted. Nobody can see it any more.",
  },
  left: {
    tone: "success",
    text: () =>
      "You left the group. Your friendships and timetable are unchanged.",
  },
  group_not_found: {
    tone: "error",
    text: () => "That group doesn't exist, or you're not a member.",
  },
  owner_only: {
    tone: "error",
    text: () => "Only the group's owner can do that.",
  },
  owner_must_transfer: {
    tone: "error",
    text: () =>
      "You own this group. Make someone else the owner, or delete the group, before leaving.",
  },
  group_limit_reached: {
    tone: "error",
    text: () =>
      "You already own 20 groups. Delete one before creating another.",
  },
  invalid_name: {
    tone: "error",
    text: () => "Group names are 1 to 60 characters.",
  },
  unavailable: {
    tone: "error",
    text: () => "We couldn't reach SlotSync. Please try again.",
  },
} as const satisfies Record<
  string,
  { tone: "success" | "info" | "error"; text: (name: string) => string }
>;

export type GroupNoticeCode = keyof typeof GROUP_NOTICES;

export function isGroupNoticeCode(value: unknown): value is GroupNoticeCode {
  return typeof value === "string" && Object.hasOwn(GROUP_NOTICES, value);
}
