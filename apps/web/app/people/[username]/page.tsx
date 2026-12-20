import Link from "next/link";
import { notFound } from "next/navigation";
import { publicEnv } from "@/lib/env";
import { photoUrl } from "@/lib/photos";
import { lookupPerson, normalizeUsername } from "@/lib/people";
import { requireProfileAnd } from "@/lib/session";
import { getPersonTimetable } from "@/lib/timetable";
import { ProfileBody } from "../profile";
import { first, LINK, Notice } from "../ui";
import { TITLE } from "@/components/ui";

export const metadata = { title: "Person · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="pp px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
      <p>
        <Link href="/people" className="pp-back">
          Back to People
        </Link>
      </p>
      {children}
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

  return (
    <Shell>
      <Notice code={first(query.notice)} who={username} />
      <ProfileBody
        person={person}
        photo={photoUrl(person.photo_url, publicEnv().supabaseUrl)}
        timetable={timetable}
        base={`/people/${person.username}`}
        from="person"
        confirm={first(query.confirm)}
        day={first(query.day)}
        title="h1"
      />
    </Shell>
  );
}
