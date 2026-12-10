import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CARD,
  DANGER,
  FOCUS,
  first,
  LINK,
  PersonLine,
  PRIMARY,
  SECONDARY,
} from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import { CopyField } from "@/components/copy-field";
import { getGroup, GROUP_NAME_MAX, normalizeGroupId } from "@/lib/groups";
import { normalizeUsername } from "@/lib/people";
import { getPrivacy, LEVEL_LABEL } from "@/lib/privacy";
import { saveGroupVisibilityAction } from "@/app/settings/privacy/actions";
import {
  EXPIRY_OPTIONS,
  inviteUrl,
  listGroupInvites,
  USE_OPTIONS,
  type GroupInvite,
} from "@/lib/invites";
import { requireProfile } from "@/lib/session";
import {
  createInviteAction,
  deleteGroupAction,
  leaveGroupAction,
  removeMemberAction,
  renameGroupAction,
  revokeInviteAction,
  transferOwnershipAction,
} from "../actions";
import { GroupNotice } from "../ui";

export const metadata = { title: "Group · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/groups" className={LINK}>
            Back to Groups
          </Link>
        </p>
        {children}
      </div>
    </main>
  );
}

/** A button in its own form that carries the group id. */
function GroupButton({
  action,
  group,
  label,
  className,
}: {
  action: (formData: FormData) => Promise<void>;
  group: string;
  label: string;
  className: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="group" value={group} />
      <button type="submit" className={className}>
        {label}
      </button>
    </form>
  );
}

const DATE = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function describe(invite: GroupInvite): string {
  const expiry = invite.expires_at
    ? `Expires ${DATE.format(new Date(invite.expires_at))}`
    : "Never expires";
  const used =
    invite.max_uses === null
      ? `${invite.uses} joined, no limit`
      : `${invite.uses} of ${invite.max_uses} places used`;
  return `${expiry} · ${used}`;
}

export default async function GroupPage({ params, searchParams }: Props) {
  const { id: raw } = await params;
  const id = normalizeGroupId(raw);
  const gate = await requireProfile(`/groups/${encodeURIComponent(raw)}`);
  if (!id) notFound();
  const query = await searchParams;
  const notice = first(query.notice);

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={`/groups/${id}`} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const env = publicEnv();
  const [result, invites, privacy] = await Promise.all([
    getGroup(env.apiBaseUrl, gate.accessToken, id),
    listGroupInvites(env.apiBaseUrl, gate.accessToken, id),
    getPrivacy(env.apiBaseUrl, gate.accessToken),
  ]);
  if (!result.ok) {
    // A missing group and someone else's group look the same (REL-02).
    const missing = result.reason === "rejected" && result.status === 404;
    return (
      <Shell>
        <h1 className="text-3xl font-semibold">
          {missing ? "Group not found" : "Something went wrong"}
        </h1>
        <p role={missing ? undefined : "alert"}>
          {missing ? (
            <>This group doesn&apos;t exist, or you&apos;re not a member.</>
          ) : (
            <>
              We couldn&apos;t load this group.{" "}
              <Link href={`/groups/${id}`} className={LINK}>
                Try again
              </Link>
            </>
          )}
        </p>
      </Shell>
    );
  }

  const group = result.value;
  const isOwner = group.my_role === "owner";
  const confirm = first(query.confirm);
  const editing = isOwner && first(query.edit) === "name";
  const who = normalizeUsername(first(query.who));
  const target = group.members.find(
    (m) => m.username === who && m.username !== gate.profile.username,
  );

  return (
    <Shell>
      <GroupNotice code={notice} name={group.name} />
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold">{group.name}</h1>
        <p className="text-slate-700">
          {group.members.length}{" "}
          {group.members.length === 1 ? "member" : "members"} ·{" "}
          {isOwner ? "you own this group" : "you are a member"}
        </p>
        <p>
          <Link href={`/find?group=${group.id}`} className={LINK}>
            Find a time with this group
          </Link>
        </p>
      </header>

      <section aria-labelledby="members-heading" className={CARD}>
        <h2 id="members-heading" className="text-lg font-semibold">
          Members
        </h2>
        <p className="text-slate-700">
          Only members see this list. Being in a group together doesn&apos;t
          make you friends.
        </p>
        <ul className="space-y-3" data-testid="members">
          {group.members.map((member) => (
            <li
              key={member.username}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <PersonLine
                person={member}
                link={member.username !== gate.profile.username}
              />
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-slate-700">
                  {member.role === "owner" ? "Owner" : "Member"}
                  {member.username === gate.profile.username && " (you)"}
                </p>
                {isOwner && member.username !== gate.profile.username && (
                  <>
                    <Link
                      href={`/groups/${group.id}?confirm=transfer&who=${member.username}`}
                      aria-label={`Make ${member.display_name} the owner`}
                      className={LINK}
                    >
                      Make owner
                    </Link>
                    <Link
                      href={`/groups/${group.id}?confirm=remove&who=${member.username}`}
                      aria-label={`Remove ${member.display_name} from the group`}
                      className={LINK}
                    >
                      Remove
                    </Link>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
        {isOwner && target && confirm === "transfer" && (
          <div
            role="group"
            aria-labelledby="confirm-transfer"
            className="space-y-3 rounded border border-amber-700 bg-amber-50 p-4"
          >
            <p id="confirm-transfer" className="font-medium">
              Make {target.display_name} the owner of {group.name}? They will
              manage members and links, and you will become an ordinary member.
              Owners see no more of anyone&apos;s timetable than other members.
            </p>
            <div className="flex flex-wrap gap-2">
              <form action={transferOwnershipAction}>
                <input type="hidden" name="group" value={group.id} />
                <input type="hidden" name="username" value={target.username} />
                <button type="submit" className={PRIMARY}>
                  Make {target.display_name} owner
                </button>
              </form>
              <Link href={`/groups/${group.id}`} className={SECONDARY}>
                Cancel
              </Link>
            </div>
          </div>
        )}
        {isOwner && target && confirm === "remove" && (
          <div
            role="group"
            aria-labelledby="confirm-remove"
            className="space-y-3 rounded border border-red-700 bg-red-50 p-4"
          >
            <p id="confirm-remove" className="font-medium">
              Remove {target.display_name} from {group.name}? They lose access
              to the group straight away and won&apos;t be told. Friendships are
              not affected, and they could rejoin with an active link.
            </p>
            <div className="flex flex-wrap gap-2">
              <form action={removeMemberAction}>
                <input type="hidden" name="group" value={group.id} />
                <input type="hidden" name="username" value={target.username} />
                <button type="submit" className={DANGER}>
                  Remove {target.display_name}
                </button>
              </form>
              <Link href={`/groups/${group.id}`} className={SECONDARY}>
                Cancel
              </Link>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="visibility-heading" className={CARD}>
        <h2 id="visibility-heading" className="text-lg font-semibold">
          What this group sees of you
        </h2>
        {!privacy.ok ? (
          <p role="alert">
            We couldn&apos;t load your privacy settings.{" "}
            <Link href={`/groups/${group.id}`} className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <form
            action={saveGroupVisibilityAction}
            className="flex flex-wrap items-end gap-2"
          >
            <input type="hidden" name="group" value={group.id} />
            <input type="hidden" name="from" value="group" />
            <label htmlFor="group-visibility" className="w-full">
              Members see your timetable at this level, unless you chose a
              setting for someone in{" "}
              <Link href="/settings/privacy" className={LINK}>
                Privacy settings
              </Link>
              . Being the owner gives no one extra access.
            </label>
            <select
              id="group-visibility"
              name="choice"
              defaultValue={
                privacy.value.groups.find((g) => g.id === group.id)
                  ?.visibility ?? "default"
              }
              className={`rounded border border-slate-500 bg-white px-2 py-1.5 ${FOCUS}`}
            >
              <option value="default">
                Use my default (
                {LEVEL_LABEL[privacy.value.default_visibility].toLowerCase()})
              </option>
              <option value="full">{LEVEL_LABEL.full}</option>
              <option value="availability">{LEVEL_LABEL.availability}</option>
            </select>
            <button type="submit" className={PRIMARY}>
              Save group setting
            </button>
          </form>
        )}
      </section>

      <section aria-labelledby="invite-heading" className={CARD}>
        <h2 id="invite-heading" className="text-lg font-semibold">
          Invite people
        </h2>
        <p className="text-slate-700">
          Anyone with an active link can ask to join after signing in. Share it
          only with people you want in the group.
          {!isOwner && " Only the owner can create or withdraw links."}
        </p>
        {!invites.ok ? (
          <p role="alert">
            We couldn&apos;t load the invitation links.{" "}
            <Link href={`/groups/${group.id}`} className={LINK}>
              Try again
            </Link>
          </p>
        ) : invites.value.length === 0 ? (
          <p className="text-slate-700">
            {isOwner
              ? "There are no active links. Create one below."
              : "There are no active links. Ask the owner for one."}
          </p>
        ) : (
          <ul className="space-y-4" data-testid="invite-links">
            {invites.value.map((invite, index) => (
              <li key={invite.id} className="space-y-1">
                <CopyField
                  label={`Invitation link ${index + 1}`}
                  value={inviteUrl(env.siteUrl, invite.token)}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-700">{describe(invite)}</p>
                  {isOwner && (
                    <form action={revokeInviteAction}>
                      <input type="hidden" name="group" value={group.id} />
                      <input type="hidden" name="invite" value={invite.id} />
                      <button
                        type="submit"
                        aria-label={`Withdraw invitation link ${index + 1}`}
                        className={SECONDARY}
                      >
                        Withdraw
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {isOwner && (
          <form
            action={createInviteAction}
            className="flex flex-wrap items-end gap-3"
          >
            <input type="hidden" name="group" value={group.id} />
            <div className="space-y-1">
              <label htmlFor="expires_in" className="block font-medium">
                Expires after
              </label>
              <select
                id="expires_in"
                name="expires_in"
                defaultValue="7d"
                className={`rounded border border-slate-500 px-2 py-1.5 ${FOCUS}`}
              >
                {EXPIRY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="max_uses" className="block font-medium">
                Who can join
              </label>
              <select
                id="max_uses"
                name="max_uses"
                defaultValue="none"
                className={`rounded border border-slate-500 px-2 py-1.5 ${FOCUS}`}
              >
                {USE_OPTIONS.map((option) => (
                  <option
                    key={option.label}
                    value={option.value === null ? "none" : option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className={PRIMARY}>
              Create link
            </button>
          </form>
        )}
      </section>

      {isOwner && (
        <section aria-labelledby="manage-heading" className={CARD}>
          <h2 id="manage-heading" className="text-lg font-semibold">
            Manage group
          </h2>
          {editing ? (
            <form action={renameGroupAction} className="flex gap-2">
              <input type="hidden" name="group" value={group.id} />
              <label htmlFor="rename" className="sr-only">
                New group name
              </label>
              <input
                id="rename"
                name="name"
                required
                maxLength={GROUP_NAME_MAX}
                defaultValue={group.name}
                autoComplete="off"
                className={`min-w-0 flex-1 rounded border border-slate-500 px-3 py-1.5 ${FOCUS}`}
              />
              <button type="submit" className={PRIMARY}>
                Save name
              </button>
              <Link href={`/groups/${group.id}`} className={SECONDARY}>
                Cancel
              </Link>
            </form>
          ) : (
            <p>
              <Link href={`/groups/${group.id}?edit=name`} className={LINK}>
                Rename group
              </Link>
            </p>
          )}
          {confirm === "delete" ? (
            <div
              role="group"
              aria-labelledby="confirm-delete"
              className="space-y-3 rounded border border-red-700 bg-red-50 p-4"
            >
              <p id="confirm-delete" className="font-medium">
                Delete {group.name} for everyone? Members lose access to the
                group. Friendships and timetables are not affected. This cannot
                be undone.
              </p>
              <div className="flex flex-wrap gap-2">
                <GroupButton
                  action={deleteGroupAction}
                  group={group.id}
                  label="Delete group"
                  className={DANGER}
                />
                <Link href={`/groups/${group.id}`} className={SECONDARY}>
                  Keep group
                </Link>
              </div>
            </div>
          ) : (
            <p>
              <Link
                href={`/groups/${group.id}?confirm=delete`}
                className={LINK}
              >
                Delete group
              </Link>
            </p>
          )}
          <p className="text-slate-700">
            To leave, first make another member the owner, or delete the group.
          </p>
        </section>
      )}

      {!isOwner && (
        <section aria-labelledby="leave-heading" className={CARD}>
          <h2 id="leave-heading" className="text-lg font-semibold">
            Leave
          </h2>
          {confirm === "leave" ? (
            <div
              role="group"
              aria-labelledby="confirm-leave"
              className="space-y-3 rounded border border-red-700 bg-red-50 p-4"
            >
              <p id="confirm-leave" className="font-medium">
                Leave {group.name}? You&apos;ll need a new invitation to come
                back. Your friendships and timetable stay as they are.
              </p>
              <div className="flex flex-wrap gap-2">
                <GroupButton
                  action={leaveGroupAction}
                  group={group.id}
                  label="Leave group"
                  className={DANGER}
                />
                <Link href={`/groups/${group.id}`} className={SECONDARY}>
                  Stay
                </Link>
              </div>
            </div>
          ) : (
            <p>
              <Link href={`/groups/${group.id}?confirm=leave`} className={LINK}>
                Leave group
              </Link>
            </p>
          )}
        </section>
      )}
    </Shell>
  );
}
