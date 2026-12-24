import Link from "next/link";
import type { CSSProperties } from "react";
import { Face } from "@/app/people/face";
import { PeopleHead } from "@/app/people/head";
import { PersonPanel } from "@/app/people/panel";
import { first } from "@/app/people/ui";
import { PeopleTabs } from "@/components/people-tabs";
import { SubmitButton } from "@/components/ui/submit-button";
import { publicEnv } from "@/lib/env";
import {
  describeGroup,
  GROUP_NAME_MAX,
  listGroups,
  type GroupSummary,
} from "@/lib/groups";
import { listFriendRequests } from "@/lib/people";
import { requireProfileAnd } from "@/lib/session";
import { createGroupAction } from "./actions";
import { GroupNotice } from "./ui";

export const metadata = { title: "Groups · SlotSync" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Up to four faces of the other members, then "+N" for the rest. */
function FaceStack({ group }: { group: GroupSummary }) {
  const others = group.member_count - 1;
  const more = others - group.preview.length;
  if (others <= 0)
    return <span className="pp-stack-alone">Only you so far</span>;
  return (
    <span className="pp-faces" aria-hidden="true">
      {group.preview.map((face) => (
        <Face
          key={face.username}
          name={face.display_name}
          username={face.username}
          photo={null}
          size={44}
        />
      ))}
      {more > 0 && <span className="pp-face pp-face-more">+{more}</span>}
    </span>
  );
}

function PlusIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/**
 * Groups under People (Task 037e, approved design): each group as a card
 * with its members' faces, how many there are and a shortcut to find a
 * time; a dashed card opens New group in a dialog (?new=1), which works
 * without JavaScript and closes with Back.
 */
export default async function GroupsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const loaded = await requireProfileAnd("/groups", (token) => {
    const api = publicEnv().apiBaseUrl;
    return Promise.all([
      listGroups(api, token),
      listFriendRequests(api, token),
    ]);
  });
  const params = await searchParams;
  const creating = first(params.new) === "1";

  if (loaded.state === "unavailable") {
    return (
      <main className="pp px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
        <h1 className="pp-title">People</h1>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href="/groups" className="pp-link">
            Try again
          </Link>
        </p>
      </main>
    );
  }

  const [groups, requests] = loaded.data;
  const waiting = requests.ok ? requests.value.incoming.length : 0;
  const notice = first(params.notice);

  return (
    <main className="pp px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
      <PeopleHead inviteHref="/people?invite=1" />
      {!creating && <GroupNotice code={notice} />}
      <PeopleTabs current="groups" waiting={waiting} />

      <section aria-labelledby="groups-heading" className="pp-view">
        <h2 id="groups-heading" className="sr-only">
          Your groups{groups.ok && ` (${groups.value.length})`}
        </h2>
        {!groups.ok ? (
          <p role="alert" className="pp-card">
            We couldn&apos;t load your groups.{" "}
            <Link href="/groups" className="pp-link">
              Try again
            </Link>
          </p>
        ) : groups.value.length === 0 ? (
          <div className="pp-card pp-empty-state">
            <p className="pp-empty-title">No groups yet.</p>
            <p>
              Make one for a class, a club or your flat, then share its link.
              Groups are private, and joining one never makes anyone your
              friend.
            </p>
            <Link href="/groups?new=1" scroll={false} className="pp-primary">
              <PlusIcon />
              New group
            </Link>
          </div>
        ) : (
          <ul className="pp-grid pp-groups" data-testid="groups">
            {groups.value.map((group, i) => (
              <li key={group.id} style={{ "--i": i } as CSSProperties}>
                <article className="pp-group">
                  <FaceStack group={group} />
                  <h3 className="pp-group-name">
                    <Link href={`/groups/${group.id}`}>{group.name}</Link>
                  </h3>
                  <p className="pp-status">{describeGroup(group)}</p>
                  {group.member_count > 1 && (
                    <Link
                      href={`/find?group=${group.id}`}
                      className="pp-secondary pp-group-find"
                    >
                      Find a time
                      <span className="sr-only"> for {group.name}</span>
                    </Link>
                  )}
                </article>
              </li>
            ))}
            <li style={{ "--i": groups.value.length } as CSSProperties}>
              <Link
                href="/groups?new=1"
                scroll={false}
                className="pp-group pp-group-new"
              >
                <PlusIcon />
                New group
              </Link>
            </li>
          </ul>
        )}
      </section>

      {creating && (
        <PersonPanel closeHref="/groups" label="New group" className="pp-modal">
          <div className="pp-invite pp-new-group">
            <h2 className="pp-modal-title">New group</h2>
            <GroupNotice code={notice} />
            <p className="pp-hint">
              Only members can see who is in a group, and joining a group never
              makes anyone your friend. You&apos;ll get a link to share next.
            </p>
            <form action={createGroupAction}>
              <label htmlFor="group-name" className="pp-field">
                <span>Group name</span>
                <input
                  id="group-name"
                  name="name"
                  required
                  maxLength={GROUP_NAME_MAX}
                  autoComplete="off"
                  placeholder="Physics lab"
                />
              </label>
              <div className="pp-row">
                <SubmitButton className="pp-primary">Create</SubmitButton>
                <Link href="/groups" scroll={false} className="pp-quiet">
                  Cancel
                </Link>
              </div>
            </form>
          </div>
        </PersonPanel>
      )}
    </main>
  );
}
