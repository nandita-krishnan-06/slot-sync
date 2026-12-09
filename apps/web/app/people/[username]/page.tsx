import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { publicEnv } from "@/lib/env";
import { lookupPerson, normalizeUsername } from "@/lib/people";
import { requireProfile } from "@/lib/session";
import { blockAction, removeFriendAction } from "../actions";
import {
  ActionButton,
  CARD,
  DANGER,
  first,
  LINK,
  Notice,
  RelationshipActions,
  SECONDARY,
} from "../ui";

export const metadata = { title: "Person · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/people" className={LINK}>
            Back to People
          </Link>
        </p>
        {children}
      </div>
    </main>
  );
}

export default async function PersonPage({ params, searchParams }: Props) {
  const { username: raw } = await params;
  const username = normalizeUsername(decodeURIComponent(raw));
  const gate = await requireProfile(`/people/${encodeURIComponent(raw)}`);
  if (!username) notFound();
  const query = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={`/people/${username}`} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const result = await lookupPerson(
    publicEnv().apiBaseUrl,
    gate.accessToken,
    username,
  );
  if (!result.ok) {
    // Not found and not allowed look the same, so the page reveals nothing.
    const missing = result.reason === "rejected" && result.status === 404;
    return (
      <Shell>
        <Notice code={first(query.notice)} who={username} />
        <h1 className="text-3xl font-semibold">
          {missing ? "Person not found" : "Something went wrong"}
        </h1>
        <p role={missing ? undefined : "alert"}>
          {missing ? (
            <>No one has the username @{username}.</>
          ) : (
            <>
              We couldn&apos;t load this person right now.{" "}
              <Link href={`/people/${username}`} className={LINK}>
                Try again
              </Link>
            </>
          )}
        </p>
      </Shell>
    );
  }

  const person = result.value;
  const confirming =
    first(query.confirm) === "remove" && person.relationship === "friends";
  const canBlock =
    person.relationship !== "self" && person.relationship !== "blocked";
  const confirmingBlock = first(query.confirm) === "block" && canBlock;
  const details = person.details;

  return (
    <Shell>
      <Notice code={first(query.notice)} who={username} />
      <header className="flex items-center gap-4">
        <Avatar size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-semibold">
            {person.display_name}
          </h1>
          <p className="text-slate-700">@{person.username}</p>
        </div>
      </header>

      {details && (
        <section aria-labelledby="about-heading" className={CARD}>
          <h2 id="about-heading" className="text-lg font-semibold">
            About
          </h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="font-medium">University</dt>
            <dd>{details.university}</dd>
            {details.degree && (
              <>
                <dt className="font-medium">Degree</dt>
                <dd>{details.degree}</dd>
              </>
            )}
            {details.department && (
              <>
                <dt className="font-medium">Department</dt>
                <dd>{details.department}</dd>
              </>
            )}
            {details.graduation_year && (
              <>
                <dt className="font-medium">Expected graduation</dt>
                <dd>{details.graduation_year}</dd>
              </>
            )}
          </dl>
        </section>
      )}

      <section aria-labelledby="relationship-heading" className={CARD}>
        <h2 id="relationship-heading" className="text-lg font-semibold">
          Friendship
        </h2>
        <RelationshipActions person={person} from="person" />
        {person.relationship === "friends" && (
          <p>
            <Link
              href={`/settings/privacy#u-${person.username}`}
              className={LINK}
            >
              Choose what {person.display_name} sees of your timetable
            </Link>
          </p>
        )}
        {person.relationship === "friends" &&
          (confirming ? (
            <div
              role="group"
              aria-labelledby="confirm-remove"
              className="space-y-3 rounded border border-red-700 bg-red-50 p-4"
            >
              <p id="confirm-remove" className="font-medium">
                Remove {person.display_name} as a friend? They won&apos;t be
                told, and you can send a new request later.
              </p>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  action={removeFriendAction}
                  username={person.username}
                  label="Remove friend"
                  accessibleName={`Remove friend ${person.display_name}`}
                  className={DANGER}
                  from="person"
                />
                <Link href={`/people/${person.username}`} className={SECONDARY}>
                  Keep friend
                </Link>
              </div>
            </div>
          ) : (
            <p>
              <Link
                href={`/people/${person.username}?confirm=remove`}
                className={LINK}
              >
                Remove friend
              </Link>
            </p>
          ))}
      </section>

      {canBlock && (
        <section aria-labelledby="block-heading" className={CARD}>
          <h2 id="block-heading" className="text-lg font-semibold">
            Block
          </h2>
          {confirmingBlock ? (
            <div
              role="group"
              aria-labelledby="confirm-block"
              className="space-y-3 rounded border border-red-700 bg-red-50 p-4"
            >
              <p id="confirm-block" className="font-medium">
                Block {person.display_name}? This ends your friendship and any
                requests between you. They won&apos;t be told, and they will no
                longer be able to find you or send you requests.
              </p>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  action={blockAction}
                  username={person.username}
                  label="Block"
                  accessibleName={`Block ${person.display_name}`}
                  className={DANGER}
                  from="person"
                />
                <Link href={`/people/${person.username}`} className={SECONDARY}>
                  Cancel
                </Link>
              </div>
            </div>
          ) : (
            <p>
              <Link
                href={`/people/${person.username}?confirm=block`}
                className={LINK}
              >
                Block {person.display_name}
              </Link>
            </p>
          )}
        </section>
      )}
    </Shell>
  );
}
