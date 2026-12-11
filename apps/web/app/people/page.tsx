import Link from "next/link";
import { CopyField } from "@/components/copy-field";
import { NotificationsLink } from "@/components/notifications-link";
import { QrCode } from "@/components/qr-code";
import { publicEnv } from "@/lib/env";
import {
  getPersonalLink,
  inviteUrl,
  PERSONAL_EXPIRY_OPTIONS,
} from "@/lib/invites";
import { getUnreadCount } from "@/lib/notifications";
import {
  listFriendRequests,
  listBlocked,
  listFriends,
  lookupPerson,
  normalizeUsername,
  type PersonCard,
} from "@/lib/people";
import { requireProfile } from "@/lib/session";
import {
  acceptRequestAction,
  cancelRequestAction,
  declineRequestAction,
  replacePersonalLinkAction,
  unblockAction,
  withdrawPersonalLinkAction,
} from "./actions";
import {
  ActionButton,
  CARD,
  first,
  FOCUS,
  LINK,
  Notice,
  PersonLine,
  PRIMARY,
  RelationshipActions,
  SECONDARY,
} from "./ui";

export const metadata = { title: "People · SlotSync" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function SearchResult({ person }: { person: PersonCard }) {
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3"
      data-testid="search-result"
    >
      <PersonLine person={person} link />
      <RelationshipActions person={person} from="search" />
    </div>
  );
}

export default async function PeoplePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const gate = await requireProfile("/people");
  const params = await searchParams;
  const query = first(params.u)?.trim() ?? "";
  const who = normalizeUsername(first(params.who)) ?? "";

  if (gate.state === "unavailable") {
    return (
      <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
        <div className="mx-auto max-w-lg space-y-6">
          <h1 className="text-3xl font-semibold">People</h1>
          <p role="alert">
            We could not load your account right now.{" "}
            <Link href="/people" className={LINK}>
              Try again
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const env = publicEnv();
  const api = env.apiBaseUrl;
  const username = query ? normalizeUsername(query) : null;
  const [lookup, requests, friends, blocked, personal, unread] =
    await Promise.all([
      username ? lookupPerson(api, gate.accessToken, username) : null,
      listFriendRequests(api, gate.accessToken),
      listFriends(api, gate.accessToken),
      listBlocked(api, gate.accessToken),
      getPersonalLink(api, gate.accessToken),
      getUnreadCount(api, gate.accessToken),
    ]);
  const myLink =
    personal.ok && personal.value.link
      ? inviteUrl(env.siteUrl, personal.value.link.token)
      : null;

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/groups" className={LINK}>
            Groups
          </Link>
          <NotificationsLink initial={unread.ok ? unread.value : null} />
        </p>
        <h1 className="text-3xl font-semibold">People</h1>

        <Notice code={first(params.notice)} who={who} />

        <section aria-labelledby="find-heading" className={CARD}>
          <h2 id="find-heading" className="text-lg font-semibold">
            Find someone
          </h2>
          <p className="text-slate-700">
            Ask a friend for their SlotSync username, then search for it
            exactly.
          </p>
          <form method="get" action="/people" className="flex gap-2">
            <label htmlFor="find-username" className="sr-only">
              Username
            </label>
            <input
              id="find-username"
              name="u"
              defaultValue={query}
              required
              maxLength={64}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="username"
              className={`min-w-0 flex-1 rounded border border-slate-500 px-3 py-1.5 ${FOCUS}`}
            />
            <button type="submit" className={PRIMARY}>
              Find
            </button>
          </form>
          {query && !username && (
            <p role="alert">
              Usernames are 3 to 24 letters, digits or underscores, starting
              with a letter.
            </p>
          )}
          {lookup && lookup.ok && <SearchResult person={lookup.value} />}
          {lookup &&
            !lookup.ok &&
            (lookup.reason === "rejected" && lookup.status === 404 ? (
              <p role="status">No one has the username @{username}.</p>
            ) : (
              <p role="alert">
                We couldn&apos;t search right now. Please try again.
              </p>
            ))}
        </section>

        <section aria-labelledby="invite-heading" className={CARD}>
          <h2 id="invite-heading" className="text-lg font-semibold">
            Invite a friend
          </h2>
          <p className="text-slate-700">
            Share your link or let someone scan the QR code. Opening it lets
            them send you a friend request, which you still accept or decline.
          </p>
          {!personal.ok ? (
            <p role="alert">
              We couldn&apos;t load your invitation link.{" "}
              <Link href="/people" className={LINK}>
                Try again
              </Link>
            </p>
          ) : (
            <>
              {myLink && personal.value.link && (
                <div className="space-y-3" data-testid="personal-link">
                  <CopyField label="Your invitation link" value={myLink} />
                  <QrCode
                    value={myLink}
                    label="QR code for your invitation link"
                  />
                  <p className="text-sm text-slate-700">
                    {personal.value.link.expires_at
                      ? `Expires ${new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(personal.value.link.expires_at))}`
                      : "Never expires"}
                    {` · ${personal.value.link.uses} ${
                      personal.value.link.uses === 1 ? "request" : "requests"
                    } sent through it`}
                  </p>
                  <form action={withdrawPersonalLinkAction}>
                    <button type="submit" className={SECONDARY}>
                      Withdraw link
                    </button>
                  </form>
                </div>
              )}
              <form
                action={replacePersonalLinkAction}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="space-y-1">
                  <label
                    htmlFor="personal-expiry"
                    className="block font-medium"
                  >
                    Link expires after
                  </label>
                  <select
                    id="personal-expiry"
                    name="expires_in"
                    defaultValue="30d"
                    className={`rounded border border-slate-500 px-2 py-1.5 ${FOCUS}`}
                  >
                    {PERSONAL_EXPIRY_OPTIONS.map((option) => (
                      <option
                        key={option.label}
                        value={option.value ?? "never"}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className={PRIMARY}>
                  {myLink ? "Make a new link" : "Create my link"}
                </button>
              </form>
              {myLink && (
                <p className="text-sm text-slate-700">
                  Making a new link stops the current one from working.
                </p>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="friends-heading" className={CARD}>
          <h2 id="friends-heading" className="text-lg font-semibold">
            Friends{friends.ok && ` (${friends.value.length})`}
          </h2>
          {!friends.ok ? (
            <p role="alert">
              We couldn&apos;t load your friends.{" "}
              <Link href="/people" className={LINK}>
                Try again
              </Link>
            </p>
          ) : friends.value.length === 0 ? (
            <p className="text-slate-700">
              No friends yet. Find someone by their username above.
            </p>
          ) : (
            <ul className="space-y-3" data-testid="friends">
              {friends.value.map((friend) => (
                <li key={friend.username}>
                  <PersonLine person={friend} link />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="requests-heading" className={CARD}>
          <h2 id="requests-heading" className="text-lg font-semibold">
            Friend requests
          </h2>
          {!requests.ok ? (
            <p role="alert">
              We couldn&apos;t load your requests.{" "}
              <Link href="/people" className={LINK}>
                Try again
              </Link>
            </p>
          ) : (
            <>
              <h3 className="font-semibold">
                Received ({requests.value.incoming.length})
              </h3>
              {requests.value.incoming.length === 0 ? (
                <p className="text-slate-700">No requests waiting for you.</p>
              ) : (
                <ul className="space-y-3" data-testid="incoming-requests">
                  {requests.value.incoming.map(({ person }) => (
                    <li
                      key={person.username}
                      className="flex flex-wrap items-center justify-between gap-3"
                    >
                      <PersonLine person={person} link />
                      <div className="flex gap-2">
                        <ActionButton
                          action={acceptRequestAction}
                          username={person.username}
                          label="Accept"
                          accessibleName={`Accept request from ${person.display_name}`}
                          className={PRIMARY}
                        />
                        <ActionButton
                          action={declineRequestAction}
                          username={person.username}
                          label="Decline"
                          accessibleName={`Decline request from ${person.display_name}`}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <h3 className="font-semibold">
                Sent ({requests.value.outgoing.length})
              </h3>
              {requests.value.outgoing.length === 0 ? (
                <p className="text-slate-700">
                  You have no requests waiting for an answer.
                </p>
              ) : (
                <ul className="space-y-3" data-testid="outgoing-requests">
                  {requests.value.outgoing.map(({ person }) => (
                    <li
                      key={person.username}
                      className="flex flex-wrap items-center justify-between gap-3"
                    >
                      <PersonLine person={person} link />
                      <ActionButton
                        action={cancelRequestAction}
                        username={person.username}
                        label="Cancel"
                        accessibleName={`Cancel request to ${person.display_name}`}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
        <section aria-labelledby="blocked-heading" className={CARD}>
          <h2 id="blocked-heading" className="text-lg font-semibold">
            Blocked{blocked.ok && ` (${blocked.value.length})`}
          </h2>
          {!blocked.ok ? (
            <p role="alert">
              We couldn&apos;t load your blocked list.{" "}
              <Link href="/people" className={LINK}>
                Try again
              </Link>
            </p>
          ) : blocked.value.length === 0 ? (
            <p className="text-slate-700">You haven&apos;t blocked anyone.</p>
          ) : (
            <ul className="space-y-3" data-testid="blocked">
              {blocked.value.map((person) => (
                <li
                  key={person.username}
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <PersonLine person={person} link />
                  <ActionButton
                    action={unblockAction}
                    username={person.username}
                    label="Unblock"
                    accessibleName={`Unblock ${person.display_name}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
