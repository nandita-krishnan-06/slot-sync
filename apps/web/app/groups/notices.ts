/**
 * Messages shown on the group pages after an action. Pages read `notice`
 * from the URL, so only these known codes are ever rendered. `name` is the
 * group name when the page knows it.
 */
export const GROUP_NOTICES = {
  created: {
    tone: "success",
    text: (name: string) =>
      `You created ${name}. Share the invitation link below to add people.`,
  },
  joined: {
    tone: "success",
    text: (name: string) => `You joined ${name}.`,
  },
  already_member: {
    tone: "info",
    text: (name: string) => `You're already a member of ${name}.`,
  },
  link_created: {
    tone: "success",
    text: () => "New invitation link created. Copy it below to share it.",
  },
  link_revoked: {
    tone: "success",
    text: () => "Link withdrawn. Nobody else can join with it.",
  },
  invite_limit_reached: {
    tone: "error",
    text: () =>
      "This group already has 20 active links. Withdraw one before creating another.",
  },
  invite_not_found: {
    tone: "info",
    text: () => "That link isn't part of this group.",
  },
  invite_not_valid: {
    tone: "error",
    text: () => "That invitation can't be used.",
  },
  invalid_preset: {
    tone: "error",
    text: () => "Choose one of the offered expiry and limit options.",
  },
  transferred: {
    tone: "success",
    text: () =>
      "Ownership handed over. You are now an ordinary member and can leave if you want.",
  },
  removed: {
    tone: "success",
    text: () =>
      "Member removed. They lost access to the group straight away; friendships are unchanged.",
  },
  member_not_found: {
    tone: "info",
    text: () => "That person isn't a member of this group any more.",
  },
  self_transfer: { tone: "error", text: () => "You already own this group." },
  self_remove: {
    tone: "error",
    text: () => "To leave, make someone else the owner or delete the group.",
  },
  group_saved: {
    tone: "success",
    text: (name: string) => `Saved what ${name} sees of your timetable.`,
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
