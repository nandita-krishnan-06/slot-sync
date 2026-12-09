import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { publicEnv } from "@/lib/env";
import {
  listFriendRequests,
  lookupPerson,
  normalizeUsername,
  type PersonCard,
} from "@/lib/people";
import { requireProfile } from "@/lib/session";
import {
  acceptRequestAction,
  cancelRequestAction,
  declineRequestAction,
  sendRequestAction,
} from "./actions";
import { isNoticeCode, NOTICES } from "./notices";

export const metadata = { title: "People · SlotSync" };
export const dynamic = "force-dynamic";

const LINK =
  "text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
const PRIMARY = `rounded bg-blue-800 px-3 py-1.5 font-medium text-white ${FOCUS}`;
const SECONDARY = `rounded border border-slate-500 px-3 py-1.5 font-medium ${FOCUS}`;
const CARD = "space-y-3 rounded-lg border border-slate-300 bg-white p-5";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** One button in its own form, carrying the person's username. */
function ActionButton({
  action,
  username,
  label,
  accessibleName,
  primary = false,
  fromSearch = false,
}: {
  action: (formData: FormData) => Promise<void>;
  username: string;
  label: string;
  accessibleName: string;
  primary?: boolean;
  fromSearch?: boolean;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="username" value={username} />
      {fromSearch && <input type="hidden" name="from" value="search" />}
      <button
        type="submit"
        aria-label={accessibleName}
        className={primary ? PRIMARY : SECONDARY}
      >
        {label}
      </button>
    </form>
  );
}

function PersonLine({
  person,
}: {
  person: { display_name: string; username: string };
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar size={40} />
      <div className="min-w-0">
        <p className="truncate font-medium">{person.display_name}</p>
        <p className="truncate text-slate-700">@{person.username}</p>
      </div>
    </div>
  );
}

function SearchResult({ person }: { person: PersonCard }) {
  const name = person.display_name;
  const actions = {
    self: <p className="text-slate-700">This is you.</p>,
    none: (
      <ActionButton
        action={sendRequestAction}
        username={person.username}
        label="Send friend request"
        accessibleName={`Send friend request to ${name}`}
        primary
        fromSearch
      />
    ),
    outgoing_request: (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-slate-700">Request sent</p>
        <ActionButton
          action={cancelRequestAction}
          username={person.username}
          label="Cancel request"
          accessibleName={`Cancel request to ${name}`}
          fromSearch
        />
      </div>
    ),
    incoming_request: (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-slate-700">Sent you a request</p>
        <ActionButton
          action={acceptRequestAction}
          username={person.username}
          label="Accept"
          accessibleName={`Accept request from ${name}`}
          primary
          fromSearch
        />
        <ActionButton
          action={declineRequestAction}
          username={person.username}
          label="Decline"
          accessibleName={`Decline request from ${name}`}
          fromSearch
        />
      </div>
    ),
    friends: <p className="text-slate-700">You are friends.</p>,
  }[person.relationship];

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3"
      data-testid="search-result"
    >
      <PersonLine person={person} />
      {actions}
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
  const noticeCode = first(params.notice);
  const who = normalizeUsername(first(params.who)) ?? "";
  const notice = isNoticeCode(noticeCode) ? NOTICES[noticeCode] : null;

  if (gate.state === "unavailable") {
    return (
      <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
        <div className="mx-auto max-w-lg space-y-6">
          <h1 className="text-3xl font-semibold">People</h1>
          <p role="alert">
            We could not load your account right now.{" "}
            <a href="/people" className={LINK}>
              Try again
            </a>
          </p>
        </div>
      </main>
    );
  }

  const api = publicEnv().apiBaseUrl;
  const username = query ? normalizeUsername(query) : null;
  const [lookup, requests] = await Promise.all([
    username ? lookupPerson(api, gate.accessToken, username) : null,
    listFriendRequests(api, gate.accessToken),
  ]);

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">People</h1>

        {notice && (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            data-testid="notice"
            className={
              notice.tone === "error"
                ? "rounded border border-red-700 bg-red-50 p-3 text-red-900"
                : "rounded border border-slate-400 bg-white p-3"
            }
          >
            {notice.text(who)}
          </p>
        )}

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

        <section aria-labelledby="requests-heading" className={CARD}>
          <h2 id="requests-heading" className="text-lg font-semibold">
            Friend requests
          </h2>
          {!requests.ok ? (
            <p role="alert">
              We couldn&apos;t load your requests.{" "}
              <a href="/people" className={LINK}>
                Try again
              </a>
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
                      <PersonLine person={person} />
                      <div className="flex gap-2">
                        <ActionButton
                          action={acceptRequestAction}
                          username={person.username}
                          label="Accept"
                          accessibleName={`Accept request from ${person.display_name}`}
                          primary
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
                      <PersonLine person={person} />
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
      </div>
    </main>
  );
}
