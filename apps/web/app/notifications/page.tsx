import Link from "next/link";
import {
  acceptRequestAction,
  declineRequestAction,
} from "@/app/people/actions";
import { ActionButton, first, Notice } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  dayGroups,
  listNotifications,
  notificationHref,
  notificationKind,
  whenText,
  type Notification,
  type NotificationKind,
} from "@/lib/notifications";
import { normalizeUsername } from "@/lib/people";
import { requireProfileAnd } from "@/lib/session";
import {
  markAllReadAction,
  markReadAction,
  openNotificationAction,
} from "./actions";
import { Callout } from "@/components/ui";
import "@/app/people/people.css";
import "./notifications.css";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Notifications · SlotSync" };
export const dynamic = "force-dynamic";

const OWN_NOTICES: Record<string, { error: boolean; text: string }> = {
  all_read: { error: false, text: "All caught up." },
  gone: { error: true, text: "That notification is no longer available." },
  unavailable: {
    error: true,
    text: "We couldn't do that right now. Please try again.",
  },
};

const KIND_ICON: Record<NotificationKind, string> = {
  request:
    "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0M19 8v6M16 11h6",
  accepted: "M5 12l5 5 9-10",
  group:
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-4-5.6",
  owner: "M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z",
  gone: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
};

const KIND_HUE: Record<NotificationKind, string> = {
  request: "blue",
  accepted: "coral",
  group: "sage",
  owner: "sand",
  gone: "lavender",
};

function openLabel(item: Notification): string {
  if (item.link === "group") return "Open group";
  if (item.link === "requests") return "See requests";
  return "View profile";
}

function Item({ item, index }: { item: Notification; index: number }) {
  const href = notificationHref(item);
  const name = item.username ?? "";
  const kind = notificationKind(item.event_type);
  return (
    <li
      className="nt-item"
      data-read={item.read ? "true" : "false"}
      data-hue={KIND_HUE[kind]}
      data-testid="notification"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
    >
      <span className="nt-tile" aria-hidden="true">
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={KIND_ICON[kind]} />
        </svg>
        {!item.read && <span className="nt-dot" />}
      </span>
      <span className="nt-body">
        <span className="nt-text">
          {!item.read && <span className="sr-only">Unread: </span>}
          {item.text}
        </span>{" "}
        <time className="nt-time" dateTime={item.created_at}>
          {whenText(item.created_at)}
        </time>
      </span>
      <span className="nt-actions">
        {item.respond && name && (
          <>
            <ActionButton
              action={acceptRequestAction}
              username={name}
              label="Accept"
              accessibleName={`Accept friend request from @${name}`}
              className="pp-primary nt-btn"
              from="notifications"
            />
            <ActionButton
              action={declineRequestAction}
              username={name}
              label="Decline"
              accessibleName={`Decline friend request from @${name}`}
              className="pp-secondary nt-btn"
              from="notifications"
            />
          </>
        )}
        {href && (
          <form action={openNotificationAction}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="href" value={href} />
            <SubmitButton className="pp-secondary nt-btn">
              {openLabel(item)}
            </SubmitButton>
          </form>
        )}
        {!item.read && !item.respond && (
          <form action={markReadAction}>
            <input type="hidden" name="id" value={item.id} />
            <SubmitButton
              className="nt-round"
              aria-label="Mark as read"
              title="Mark as read"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12l5 5 9-10" />
              </svg>
            </SubmitButton>
          </form>
        )}
      </span>
    </li>
  );
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const cursor = first(params.cursor) ?? null;
  const { data: page } = await requireProfileAnd("/notifications", (token) =>
    listNotifications(publicEnv().apiBaseUrl, token, cursor),
  );
  const code = first(params.notice);
  const who = normalizeUsername(first(params.who)) ?? "";
  const own =
    code && Object.hasOwn(OWN_NOTICES, code) ? OWN_NOTICES[code] : null;
  const items = page?.ok ? page.value.items : [];

  const groups = dayGroups(items);
  const unread = items.some((n) => !n.read);

  return (
    <main className="nt">
      <header className="nt-head">
        <h1 className="pp-title">Notifications</h1>
        <span className="flex-1" />
        {page?.ok && unread && (
          <form action={markAllReadAction}>
            <input type="hidden" name="up_to" value={items[0].id} />
            <SubmitButton className="pp-secondary">
              Mark all as read
            </SubmitButton>
          </form>
        )}
        <Link
          href="/settings/notifications"
          className="nt-round"
          aria-label="Notification settings"
          title="Notification settings"
        >
          <GearIcon />
        </Link>
      </header>
      {own ? (
        <Callout tone={own.error ? "error" : "success"} testId="notice">
          {own.text}
        </Callout>
      ) : (
        <Notice code={code} who={who} />
      )}

      {!page || !page.ok ? (
        <p role="alert" className="nt-error">
          We could not load your notifications.{" "}
          <Link href="/notifications" className="pp-link">
            Try again
          </Link>
        </p>
      ) : items.length === 0 ? (
        <section className="nt-empty" aria-labelledby="list-heading">
          <span className="nt-empty-bell" aria-hidden="true">
            <BellIcon />
          </span>
          <h2 id="list-heading">
            {cursor ? "No older notifications" : "You're all caught up"}
          </h2>
          <p>
            {cursor
              ? "That's everything."
              : "Friend requests and group changes will show up here."}
          </p>
          {cursor && (
            <Link href="/notifications" className="pp-secondary">
              Back to newest
            </Link>
          )}
        </section>
      ) : (
        <>
          <h2 id="list-heading" className="sr-only">
            {cursor ? "Older notifications" : "Latest"}
          </h2>
          {groups.map((group) => (
            <section
              key={group.key}
              className="nt-day"
              aria-labelledby={`day-${group.key}`}
            >
              <h3 id={`day-${group.key}`} className="nt-day-label">
                {group.label}
              </h3>
              <ol className="nt-list">
                {group.items.map((item, index) => (
                  <Item key={item.id} item={item} index={index} />
                ))}
              </ol>
            </section>
          ))}
          {(cursor || page.value.next_cursor) && (
            <nav className="nt-pages" aria-label="More notifications">
              {cursor && (
                <Link href="/notifications" className="pp-secondary">
                  Newest
                </Link>
              )}
              {page.value.next_cursor && (
                <Link
                  href={`/notifications?cursor=${encodeURIComponent(page.value.next_cursor)}`}
                  className="pp-secondary"
                >
                  Older
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </main>
  );
}

function GearIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}
