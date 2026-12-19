import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { publicEnv } from "@/lib/env";
import { photoUrl } from "@/lib/photos";
import { lookupPerson, normalizeUsername } from "@/lib/people";
import { requireProfileAnd } from "@/lib/session";
import {
  displayClasses,
  getPersonTimetable,
  weekdayIn,
  type PersonTimetable,
} from "@/lib/timetable";
import { readDay, readView, TimetableViews } from "@/app/timetable/ui";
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
import { HEADING, HINT, TITLE } from "@/components/ui";

export const metadata = { title: "Person · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="px-5 py-10 sm:py-14">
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
  const loaded = await requireProfileAnd(
    `/people/${encodeURIComponent(raw)}`,
    async (token) =>
      username ? lookupPerson(publicEnv().apiBaseUrl, token, username) : null,
  );
  if (!username) notFound();
  const query = await searchParams;

  if (loaded.state === "unavailable") {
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

  const { gate, data: result } = loaded;
  if (result === null) notFound();
  if (!result.ok) {
    // Not found and not allowed look the same, so the page reveals nothing.
    const missing = result.reason === "rejected" && result.status === 404;
    return (
      <Shell>
        <Notice code={first(query.notice)} who={username} />
        <h1 className={TITLE}>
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
  // Schedule access is decided by the API's privacy rule, not by the
  // relationship shown here: a shared group can grant it without friendship.
  const timetable =
    person.relationship === "self"
      ? null
      : await getPersonTimetable(
          publicEnv().apiBaseUrl,
          gate.accessToken,
          username,
        );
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
        <Avatar
          size={56}
          src={photoUrl(person.photo_url, publicEnv().supabaseUrl)}
        />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-semibold">
            {person.display_name}
          </h1>
          <p className="text-ink-quiet">@{person.username}</p>
        </div>
      </header>

      {details && (
        <section aria-labelledby="about-heading" className={CARD}>
          <h2 id="about-heading" className={HEADING}>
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

      {person.relationship === "self" ? (
        <section aria-labelledby="timetable-heading" className={CARD}>
          <h2 id="timetable-heading" className={HEADING}>
            Timetable
          </h2>
          <p>
            <Link href="/timetable" className={LINK}>
              View and edit your timetable
            </Link>
          </p>
        </section>
      ) : (
        timetable && (
          <>
            {timetable.ok && (
              <p>
                <Link
                  href={`/find?with=${encodeURIComponent(person.username)}`}
                  className={LINK}
                >
                  Find a time with {person.display_name}
                </Link>
              </p>
            )}
            <PersonTimetableSection
              name={person.display_name}
              username={person.username}
              result={timetable}
              view={first(query.view)}
              day={first(query.day)}
            />
          </>
        )
      )}

      <section aria-labelledby="relationship-heading" className={CARD}>
        <h2 id="relationship-heading" className={HEADING}>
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
              className="space-y-3 rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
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
          <h2 id="block-heading" className={HEADING}>
            Block
          </h2>
          {confirmingBlock ? (
            <div
              role="group"
              aria-labelledby="confirm-block"
              className="space-y-3 rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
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

function PersonTimetableSection({
  name,
  username,
  result,
  view,
  day,
}: {
  name: string;
  username: string;
  result: Awaited<ReturnType<typeof getPersonTimetable>>;
  view: string | undefined;
  day: string | undefined;
}) {
  const heading = (
    <h2 id="timetable-heading" className={HEADING}>
      Timetable
    </h2>
  );
  if (!result.ok) {
    if (result.reason === "rejected" && result.code === "no_relationship") {
      return (
        <section aria-labelledby="timetable-heading" className={CARD}>
          {heading}
          <p className="text-ink-quiet">
            You can see {name}&apos;s timetable once you are friends or share a
            group.
          </p>
        </section>
      );
    }
    if (result.reason === "rejected") return null;
    return (
      <section aria-labelledby="timetable-heading" className={CARD}>
        {heading}
        <p role="alert">
          We couldn&apos;t load {name}&apos;s timetable.{" "}
          <Link href={`/people/${username}`} className={LINK}>
            Try again
          </Link>
        </p>
      </section>
    );
  }
  const timetable: PersonTimetable = result.value;
  const semester = timetable.semester;
  return (
    <section
      aria-labelledby="timetable-heading"
      className={CARD}
      data-testid="person-timetable"
    >
      {heading}
      {!semester ? (
        <p className="text-ink-quiet">
          {name} hasn&apos;t added a timetable yet.
        </p>
      ) : (
        <>
          <p className="text-ink-quiet">
            {"number" in semester && `Semester ${semester.number}. `}
            Times are in {semester.timezone}.{" "}
            {timetable.visibility === "availability" &&
              `${name} shares when they have class, not what the classes are.`}
          </p>
          <p data-testid="person-readiness">
            {semester.ready ? (
              <>
                <strong>Confirmed complete</strong> by {name}.
              </>
            ) : (
              <>
                <strong>Not confirmed yet</strong> by {name}, so their free time
                counts as unknown.
              </>
            )}
          </p>
          <p className={HINT}>
            Regular weekly classes only. This is not a free-time check.
          </p>
          <TimetableViews
            classes={displayClasses(timetable)}
            view={readView(view)}
            day={readDay(day, weekdayIn(semester.timezone, new Date()))}
            basePath={`/people/${username}`}
          />
        </>
      )}
    </section>
  );
}
