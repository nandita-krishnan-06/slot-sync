import Link from "next/link";
import { redirect } from "next/navigation";
import {
  CARD,
  first,
  LINK,
  PersonLine,
  PRIMARY,
  SECONDARY,
} from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  invitePath,
  normalizeToken,
  previewInvite,
  type PersonalInvitePreview,
} from "@/lib/invites";
import { getViewer } from "@/lib/session";
import { acceptInviteAction } from "../actions";

export const metadata = { title: "Invitation · SlotSync" };
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">{children}</div>
    </main>
  );
}

function NotValid() {
  return (
    <Shell>
      <h1 className="text-3xl font-semibold">
        This invitation can&apos;t be used
      </h1>
      <p>
        It may have expired, been withdrawn or already been used by as many
        people as allowed. Ask the person who shared it for a new link.
      </p>
      <p>
        <Link href="/home" className={LINK}>
          Go to Home
        </Link>
      </p>
    </Shell>
  );
}

const DATE = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

/** A personal link: the owner's public card and one next step. */
function PersonalInvite({
  invite,
  token,
}: {
  invite: PersonalInvitePreview;
  token: string;
}) {
  const person = invite.person;
  const page = `/people/${person.username}`;
  return (
    <Shell>
      <h1 className="text-3xl font-semibold">
        Connect with {person.display_name}
      </h1>
      <section aria-labelledby="person-heading" className={CARD}>
        <h2 id="person-heading" className="sr-only">
          Who shared this link
        </h2>
        <PersonLine person={person} />
        {person.relationship === "self" && (
          <p>This is your own invitation link. Share it with friends.</p>
        )}
        {person.relationship === "none" && (
          <>
            <p className="text-slate-700">
              Sending a request doesn&apos;t make you friends yet.{" "}
              {person.display_name} has to accept it first.
            </p>
            <form action={acceptInviteAction}>
              <input type="hidden" name="token" value={token} />
              <button type="submit" className={PRIMARY}>
                Send friend request
              </button>
            </form>
          </>
        )}
        {person.relationship === "outgoing_request" && (
          <p>
            You&apos;ve already sent a request.{" "}
            <Link href={page} className={LINK}>
              See {person.display_name}&apos;s page
            </Link>
          </p>
        )}
        {person.relationship === "incoming_request" && (
          <p>
            {person.display_name} has already sent you a request.{" "}
            <Link href={page} className={LINK}>
              Accept it on their page
            </Link>
          </p>
        )}
        {person.relationship === "friends" && (
          <p>
            You&apos;re already friends.{" "}
            <Link href={page} className={LINK}>
              See {person.display_name}&apos;s page
            </Link>
          </p>
        )}
      </section>
    </Shell>
  );
}

/**
 * Opens an invitation link. Signed-out visitors see no group details at all
 * (decision D6); signed-in people see the group name, who shared the link
 * and when it expires, never the roster.
 */
export default async function InvitePage({ params, searchParams }: Props) {
  const { token: raw } = await params;
  const token = normalizeToken(raw);
  if (!token) return <NotValid />;
  const notice = first((await searchParams).notice);
  const path = invitePath(token);
  const viewer = await getViewer();

  if (viewer.state === "signed-out") {
    return (
      <Shell>
        <h1 className="text-3xl font-semibold">
          You&apos;ve been invited to SlotSync
        </h1>
        <p>
          Sign in or create a free account to see the invitation. After you
          finish setting up your profile, we&apos;ll bring you back here.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href={`${path}/start?to=sign-up`} className={PRIMARY}>
            Create an account
          </a>
          <a href={`${path}/start?to=sign-in`} className={SECONDARY}>
            Sign in
          </a>
        </div>
      </Shell>
    );
  }
  if (viewer.state === "unavailable") {
    return (
      <Shell>
        <h1 className="text-3xl font-semibold">Invitation</h1>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={path} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }
  if (!viewer.me.profile) redirect(`${path}/start?to=onboarding`);

  const result = await previewInvite(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
    token,
  );
  if (!result.ok && result.reason === "rejected" && result.status === 404)
    return <NotValid />;
  if (!result.ok) {
    return (
      <Shell>
        <h1 className="text-3xl font-semibold">Invitation</h1>
        <p role="alert">
          We couldn&apos;t load this invitation.{" "}
          <Link href={path} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const invite = result.value;
  if (invite.kind === "personal")
    return <PersonalInvite invite={invite} token={token} />;
  return (
    <Shell>
      {notice === "group_full" && (
        <p
          role="alert"
          data-testid="notice"
          className="rounded border border-red-700 bg-red-50 p-3 text-red-900"
        >
          This group is full. It can have at most 50 members.
        </p>
      )}
      {notice === "unavailable" && (
        <p
          role="alert"
          data-testid="notice"
          className="rounded border border-red-700 bg-red-50 p-3 text-red-900"
        >
          We couldn&apos;t reach SlotSync. Please try again.
        </p>
      )}
      <h1 className="text-3xl font-semibold">Join {invite.group_name}</h1>
      <section aria-labelledby="invite-heading" className={CARD}>
        <h2 id="invite-heading" className="sr-only">
          Invitation details
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="font-medium">Group</dt>
          <dd>{invite.group_name}</dd>
          {invite.invited_by && (
            <>
              <dt className="font-medium">Shared by</dt>
              <dd>
                {invite.invited_by.display_name} (@{invite.invited_by.username})
              </dd>
            </>
          )}
          {invite.expires_at && (
            <>
              <dt className="font-medium">Link expires</dt>
              <dd>{DATE.format(new Date(invite.expires_at))}</dd>
            </>
          )}
        </dl>
        {invite.already_member ? (
          <div className="flex flex-wrap items-center gap-3">
            <p>You&apos;re already a member.</p>
            <form action={acceptInviteAction}>
              <input type="hidden" name="token" value={token} />
              <button type="submit" className={SECONDARY}>
                Open the group
              </button>
            </form>
          </div>
        ) : (
          <>
            <p className="text-slate-700">
              Members of a group can see each other&apos;s names and usernames,
              and your timetable at your privacy setting. That is your full
              timetable, with subjects and classrooms, unless you choose
              availability only in{" "}
              <Link href="/settings/privacy" className={LINK}>
                Privacy settings
              </Link>
              . Joining doesn&apos;t make anyone your friend, and you don&apos;t
              need a timetable yet.
            </p>
            <form action={acceptInviteAction}>
              <input type="hidden" name="token" value={token} />
              <button type="submit" className={PRIMARY}>
                Join group
              </button>
            </form>
          </>
        )}
      </section>
    </Shell>
  );
}
