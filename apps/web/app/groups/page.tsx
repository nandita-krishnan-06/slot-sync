import Link from "next/link";
import { CARD, FOCUS, first, LINK, PRIMARY } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import { GROUP_NAME_MAX, listGroups } from "@/lib/groups";
import { requireProfile } from "@/lib/session";
import { createGroupAction } from "./actions";
import { GroupNotice } from "./ui";

export const metadata = { title: "Groups · SlotSync" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/people" className={LINK}>
            People
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Groups</h1>
        {children}
      </div>
    </main>
  );
}

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const gate = await requireProfile("/groups");
  const params = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href="/groups" className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const groups = await listGroups(publicEnv().apiBaseUrl, gate.accessToken);

  return (
    <Shell>
      <GroupNotice code={first(params.notice)} />

      <section aria-labelledby="mine-heading" className={CARD}>
        <h2 id="mine-heading" className="text-lg font-semibold">
          Your groups{groups.ok && ` (${groups.value.length})`}
        </h2>
        {!groups.ok ? (
          <p role="alert">
            We couldn&apos;t load your groups.{" "}
            <Link href="/groups" className={LINK}>
              Try again
            </Link>
          </p>
        ) : groups.value.length === 0 ? (
          <p className="text-slate-700">
            You&apos;re not in any groups yet. Create one below.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="groups">
            {groups.value.map((group) => (
              <li key={group.id}>
                <Link href={`/groups/${group.id}`} className={LINK}>
                  {group.name}
                </Link>
                <p className="text-slate-700">
                  {group.member_count}{" "}
                  {group.member_count === 1 ? "member" : "members"}
                  {group.my_role === "owner" && " · you own this group"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="create-heading" className={CARD}>
        <h2 id="create-heading" className="text-lg font-semibold">
          Create a group
        </h2>
        <p className="text-slate-700">
          Groups are private. Only members can see who is in a group, and
          joining a group never makes anyone your friend.
        </p>
        <form action={createGroupAction} className="flex gap-2">
          <label htmlFor="group-name" className="sr-only">
            Group name
          </label>
          <input
            id="group-name"
            name="name"
            required
            maxLength={GROUP_NAME_MAX}
            autoComplete="off"
            placeholder="Group name"
            className={`min-w-0 flex-1 rounded border border-slate-500 px-3 py-1.5 ${FOCUS}`}
          />
          <button type="submit" className={PRIMARY}>
            Create
          </button>
        </form>
      </section>
    </Shell>
  );
}
