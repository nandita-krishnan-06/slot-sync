import Link from "next/link";
import type { CSSProperties } from "react";
import { CopyField } from "@/components/copy-field";
import { PeopleTabs } from "@/components/people-tabs";
import { QrCode } from "@/components/qr-code";
import { SubmitButton } from "@/components/ui/submit-button";
import { publicEnv } from "@/lib/env";
import { describeUntil, getFreeNow, type FreeFriend } from "@/lib/free-now";
import { instantNow } from "@/lib/home-status";
import {
  getPersonalLink,
  inviteUrl,
  PERSONAL_EXPIRY_OPTIONS,
} from "@/lib/invites";
import {
  listBlocked,
  listFriendRequests,
  listFriends,
  lookupPerson,
  normalizeUsername,
  type PersonCard,
} from "@/lib/people";
import { photoUrl } from "@/lib/photos";
import { requireProfileAnd } from "@/lib/session";
import { whatsAppHref } from "@/lib/share";
import {
  DEFAULT_TIMEZONE,
  getMyTimetable,
  getPersonTimetable,
} from "@/lib/timetable";
import {
  acceptRequestAction,
  cancelRequestAction,
  declineRequestAction,
  replacePersonalLinkAction,
  unblockAction,
  withdrawPersonalLinkAction,
} from "./actions";
import { Face } from "./face";
import { CardLink, PersonPanel } from "./panel";
import { ProfileBody } from "./profile";
import { ActionButton, first, Notice, RelationshipActions } from "./ui";

export const metadata = { title: "People · SlotSync" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function SearchResult({
  person,
  photo,
}: {
  person: PersonCard;
  photo: string | null;
}) {
  return (
    <div className="pp-card pp-result" data-testid="search-result">
      <Face
        name={person.display_name}
        username={person.username}
        photo={photo}
        size={52}
      />
      <span className="min-w-0 flex-1">
        <Link href={`/people/${person.username}`} className="pp-name-link">
          {person.display_name}
        </Link>
        <span className="pp-sub">@{person.username}</span>
      </span>
      <RelationshipActions person={person} from="search" />
    </div>
  );
}

function QrIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3M21 21h-4M21 14v3" />
    </svg>
  );
}

/**
 * People (Task 037e, approved design): search by username and Invite in
 * the header; Friends as cards with who is free now; Requests with Accept
 * and Decline; a friend's profile in a panel; your invitation link in a
 * dialog. Groups is its own page under the same tabs.
 */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const query = first(params.u)?.trim() ?? "";
  const tab = first(params.tab) === "requests" ? "requests" : "friends";
  const inviting = first(params.invite) === "1";
  const personParam = normalizeUsername(first(params.person));
  const env = publicEnv();
  const api = env.apiBaseUrl;
  const username = query ? normalizeUsername(query) : null;
  const loaded = await requireProfileAnd("/people", (token) =>
    Promise.all([
      username ? lookupPerson(api, token, username) : null,
      listFriendRequests(api, token),
      listFriends(api, token),
      listBlocked(api, token),
      inviting ? getPersonalLink(api, token) : null,
      tab === "friends" ? getFreeNow(api, token) : null,
      tab === "friends" ? getMyTimetable(api, token) : null,
      personParam ? lookupPerson(api, token, personParam) : null,
      personParam ? getPersonTimetable(api, token, personParam) : null,
    ]),
  );
  const who = normalizeUsername(first(params.who)) ?? "";

  if (loaded.state === "unavailable") {
    return (
      <main className="pp px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
        <h1 className="pp-title">People</h1>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href="/people" className="pp-link">
            Try again
          </Link>
        </p>
      </main>
    );
  }

  const [
    lookup,
    requests,
    friends,
    blocked,
    personal,
    freeNow,
    mine,
    person,
    personTimetable,
  ] = loaded.data;
  const base = tab === "requests" ? "/people?tab=requests" : "/people";
  const waiting = requests.ok ? requests.value.incoming.length : 0;
  const panelOpen = Boolean(person?.ok);
  const zone =
    mine?.ok && mine.value.semester
      ? mine.value.semester.timezone
      : DEFAULT_TIMEZONE;
  const now = instantNow();
  const free = new Map<string, FreeFriend>(
    freeNow?.ok
      ? freeNow.value.free
          .filter((f) => Date.parse(f.free_until) > now)
          .map((f) => [f.username, f])
      : [],
  );
  const myLink =
    personal?.ok && personal.value.link
      ? inviteUrl(env.siteUrl, personal.value.link.token)
      : null;

  return (
    <main className="pp px-4 pt-4 pb-16 sm:px-8 sm:pt-8">
      <header className="pp-head">
        <h1 className="pp-title">People</h1>
        <span className="flex-1" />
        <form method="get" action="/people" className="pp-search" role="search">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <label htmlFor="find-username" className="sr-only">
            Add a friend by username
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
            placeholder="Add by username"
          />
          <SubmitButton className="pp-search-go">Find</SubmitButton>
        </form>
        <Link
          href={`${base}${base.includes("?") ? "&" : "?"}invite=1`}
          scroll={false}
          className="pp-primary"
        >
          <QrIcon />
          Invite
        </Link>
      </header>

      {!panelOpen && !inviting && (
        <Notice code={first(params.notice)} who={who} />
      )}

      {query && (
        <section aria-label="Search result" className="pp-search-result">
          {!username && (
            <p role="alert" className="pp-card">
              Usernames are 3 to 24 letters, digits or underscores, starting
              with a letter.
            </p>
          )}
          {lookup && lookup.ok && (
            <SearchResult
              person={lookup.value}
              photo={photoUrl(lookup.value.photo_url, env.supabaseUrl)}
            />
          )}
          {lookup &&
            !lookup.ok &&
            (lookup.reason === "rejected" && lookup.status === 404 ? (
              <p role="status" className="pp-card">
                No one has the username @{username}.
              </p>
            ) : (
              <p role="alert" className="pp-card">
                We couldn&apos;t search right now. Please try again.
              </p>
            ))}
        </section>
      )}

      <PeopleTabs current={tab} waiting={waiting} />

      <div className="pp-view" key={tab}>
        {tab === "friends" ? (
          <section aria-labelledby="friends-heading">
            <h2 id="friends-heading" className="sr-only">
              Friends{friends.ok && ` (${friends.value.length})`}
            </h2>
            {!friends.ok ? (
              <p role="alert" className="pp-card">
                We couldn&apos;t load your friends.{" "}
                <Link href="/people" className="pp-link">
                  Try again
                </Link>
              </p>
            ) : friends.value.length === 0 ? (
              <div className="pp-card pp-empty-state">
                <p className="pp-empty-title">No friends yet.</p>
                <p>
                  Search for a friend&apos;s username above, or send them your
                  invitation link.
                </p>
                <Link href="/people?invite=1" className="pp-primary">
                  <QrIcon />
                  Invite a friend
                </Link>
              </div>
            ) : (
              <ul className="pp-grid" data-testid="friends">
                {friends.value.map((friend, i) => {
                  const f = free.get(friend.username);
                  return (
                    <li
                      key={friend.username}
                      style={{ "--i": i } as CSSProperties}
                    >
                      <CardLink
                        href={`/people?person=${friend.username}`}
                        className="pp-friend"
                        label={friend.display_name}
                      >
                        <span className="pp-friend-face">
                          <Face
                            name={friend.display_name}
                            username={friend.username}
                            photo={null}
                            size={76}
                          />
                          {f && <span className="pp-dot" aria-hidden="true" />}
                        </span>
                        <strong>{friend.display_name}</strong>
                        <span
                          className="pp-status"
                          data-free={f ? "" : undefined}
                        >
                          {f
                            ? describeUntil(f, now, zone)
                            : `@${friend.username}`}
                        </span>
                      </CardLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <RequestsView requests={requests} blocked={blocked} />
        )}
      </div>

      {inviting && (
        <PersonPanel
          closeHref={base}
          label="Invite a friend"
          className="pp-modal"
        >
          <div className="pp-invite">
            <h2 className="pp-modal-title">Invite a friend</h2>
            <Notice code={first(params.notice)} who={who} />
            {!personal?.ok ? (
              <p role="alert">
                We couldn&apos;t load your invitation link.{" "}
                <Link href="/people?invite=1" className="pp-link">
                  Try again
                </Link>
              </p>
            ) : (
              <>
                {myLink && personal.value.link ? (
                  <div className="pp-invite-link" data-testid="personal-link">
                    <QrCode
                      value={myLink}
                      label="QR code for your invitation link"
                    />
                    <p className="pp-hint">
                      Scan or share. Opening it lets them send you a friend
                      request, which you still accept.{" "}
                      {personal.value.link.expires_at
                        ? `Works until ${new Intl.DateTimeFormat("en-IN", {
                            dateStyle: "medium",
                            timeZone: zone,
                          }).format(new Date(personal.value.link.expires_at))}.`
                        : "Never expires."}
                      {` ${personal.value.link.uses} ${
                        personal.value.link.uses === 1 ? "request" : "requests"
                      } sent through it.`}
                    </p>
                    <div className="pp-row pp-share">
                      <a
                        href={whatsAppHref(
                          `Add me on SlotSync so we can find free time together: ${myLink}`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pp-whatsapp"
                      >
                        WhatsApp
                      </a>
                    </div>
                    <CopyField label="Your invitation link" value={myLink} />
                  </div>
                ) : (
                  <p className="pp-hint">
                    Make a link to share. Anyone who opens it can send you a
                    friend request, which you still accept or decline.
                  </p>
                )}
                <details className="pp-more" open={!myLink}>
                  <summary>Link settings</summary>
                  <form
                    action={replacePersonalLinkAction}
                    className="pp-row pp-link-form"
                  >
                    <label className="pp-field">
                      <span>Link expires after</span>
                      <select name="expires_in" defaultValue="30d">
                        {PERSONAL_EXPIRY_OPTIONS.map((option) => (
                          <option
                            key={option.label}
                            value={option.value ?? "never"}
                          >
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <SubmitButton className="pp-primary">
                      {myLink ? "Make a new link" : "Create my link"}
                    </SubmitButton>
                  </form>
                  {myLink && (
                    <>
                      <p className="pp-hint">
                        Making a new link stops the current one from working.
                      </p>
                      <form action={withdrawPersonalLinkAction}>
                        <SubmitButton className="pp-quiet">
                          Withdraw link
                        </SubmitButton>
                      </form>
                    </>
                  )}
                </details>
              </>
            )}
            <Link href={base} scroll={false} className="pp-secondary">
              Done
            </Link>
          </div>
        </PersonPanel>
      )}

      {person?.ok && personParam && (
        <PersonPanel closeHref={base} label={person.value.display_name}>
          <Notice code={first(params.notice)} who={who} />
          <ProfileBody
            person={person.value}
            photo={photoUrl(person.value.photo_url, env.supabaseUrl)}
            timetable={
              person.value.relationship === "self" ? null : personTimetable
            }
            base={`/people?person=${personParam}`}
            from="panel"
            confirm={first(params.confirm)}
            day={first(params.day)}
            title="h2"
          />
        </PersonPanel>
      )}
    </main>
  );
}

type Requests = Awaited<ReturnType<typeof listFriendRequests>>;
type BlockedList = Awaited<ReturnType<typeof listBlocked>>;

function RequestsView({
  requests,
  blocked,
}: {
  requests: Requests;
  blocked: BlockedList;
}) {
  if (!requests.ok)
    return (
      <p role="alert" className="pp-card">
        We couldn&apos;t load your requests.{" "}
        <Link href="/people?tab=requests" className="pp-link">
          Try again
        </Link>
      </p>
    );
  const { incoming, outgoing } = requests.value;
  return (
    <div className="pp-requests">
      <section aria-labelledby="requests-heading" className="pp-stack">
        <h2 id="requests-heading" className="pp-section-title">
          Waiting for you ({incoming.length})
        </h2>
        {incoming.length === 0 ? (
          <p className="pp-card pp-caught-up">
            You&apos;re all caught up. No requests waiting for you.
          </p>
        ) : (
          <ul className="pp-stack" data-testid="incoming-requests">
            {incoming.map(({ person }, i) => (
              <li
                key={person.username}
                className="pp-card pp-request"
                style={{ "--i": i } as CSSProperties}
              >
                <Face
                  name={person.display_name}
                  username={person.username}
                  photo={null}
                  size={52}
                />
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/people/${person.username}`}
                    className="pp-name-link"
                  >
                    {person.display_name}
                  </Link>
                  <span className="pp-sub">@{person.username}</span>
                </span>
                <ActionButton
                  action={declineRequestAction}
                  username={person.username}
                  label="Decline"
                  accessibleName={`Decline request from ${person.display_name}`}
                  className="pp-secondary"
                  from="requests"
                />
                <ActionButton
                  action={acceptRequestAction}
                  username={person.username}
                  label="Accept"
                  accessibleName={`Accept request from ${person.display_name}`}
                  className="pp-primary"
                  from="requests"
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sent-heading" className="pp-stack">
        <h2 id="sent-heading" className="pp-section-title">
          Sent by you ({outgoing.length})
        </h2>
        {outgoing.length === 0 ? (
          <p className="pp-sub">You have no requests waiting for an answer.</p>
        ) : (
          <ul className="pp-stack" data-testid="outgoing-requests">
            {outgoing.map(({ person }) => (
              <li key={person.username} className="pp-card pp-request">
                <Face
                  name={person.display_name}
                  username={person.username}
                  photo={null}
                  size={44}
                />
                <span className="min-w-0 flex-1">
                  <Link
                    href={`/people/${person.username}`}
                    className="pp-name-link"
                  >
                    {person.display_name}
                  </Link>
                  <span className="pp-sub">@{person.username}</span>
                </span>
                <ActionButton
                  action={cancelRequestAction}
                  username={person.username}
                  label="Cancel"
                  accessibleName={`Cancel request to ${person.display_name}`}
                  className="pp-secondary"
                  from="requests"
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      <details
        className="pp-more"
        open={blocked.ok && blocked.value.length > 0}
      >
        <summary>
          Blocked people{blocked.ok ? ` (${blocked.value.length})` : ""}
        </summary>
        {!blocked.ok ? (
          <p role="alert">We couldn&apos;t load your blocked list.</p>
        ) : blocked.value.length === 0 ? (
          <p className="pp-sub">You haven&apos;t blocked anyone.</p>
        ) : (
          <ul className="pp-stack" data-testid="blocked">
            {blocked.value.map((person) => (
              <li key={person.username} className="pp-request">
                <span className="min-w-0 flex-1">
                  <strong>{person.display_name}</strong>
                  <span className="pp-sub">@{person.username}</span>
                </span>
                <ActionButton
                  action={unblockAction}
                  username={person.username}
                  label="Unblock"
                  accessibleName={`Unblock ${person.display_name}`}
                  className="pp-secondary"
                  from="requests"
                />
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
