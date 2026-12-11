import Link from "next/link";
import {
  acceptRequestAction,
  declineRequestAction,
} from "@/app/people/actions";
import {
  ActionButton,
  CARD,
  first,
  LINK,
  Notice,
  PRIMARY,
  SECONDARY,
} from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  listNotifications,
  notificationHref,
  whenText,
  type Notification,
} from "@/lib/notifications";
import { normalizeUsername } from "@/lib/people";
import { requireProfile } from "@/lib/session";
import {
  markAllReadAction,
  markReadAction,
  openNotificationAction,
} from "./actions";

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

function Item({ item }: { item: Notification }) {
  const href = notificationHref(item);
  const name = item.username ?? "";
  return (
    <li
      className={`space-y-2 rounded border p-3 ${
        item.read ? "border-slate-300 bg-white" : "border-blue-800 bg-blue-50"
      }`}
      data-testid="notification"
    >
      <p className={item.read ? "" : "font-semibold"}>
        {!item.read && <span className="mr-2 text-sm">Unread:</span>}
        {item.text}
      </p>
      <p className="text-sm text-slate-700">
        <time dateTime={item.created_at}>{whenText(item.created_at)}</time>
      </p>
      <div className="flex flex-wrap gap-3">
        {item.respond && name && (
          <>
            <ActionButton
              action={acceptRequestAction}
              username={name}
              label="Accept"
              accessibleName={`Accept friend request from @${name}`}
              className={PRIMARY}
              from="notifications"
            />
            <ActionButton
              action={declineRequestAction}
              username={name}
              label="Decline"
              accessibleName={`Decline friend request from @${name}`}
              from="notifications"
            />
          </>
        )}
        {href && (
          <form action={openNotificationAction}>
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="href" value={href} />
            <button type="submit" className={SECONDARY}>
              {item.link === "group"
                ? "Open group"
                : item.link === "requests"
                  ? "See requests"
                  : "View profile"}
            </button>
          </form>
        )}
        {!item.read && !item.respond && (
          <form action={markReadAction}>
            <input type="hidden" name="id" value={item.id} />
            <button type="submit" className={SECONDARY}>
              Mark as read
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireProfile("/notifications");
  const params = await searchParams;
  const cursor = first(params.cursor) ?? null;
  const code = first(params.notice);
  const who = normalizeUsername(first(params.who)) ?? "";
  const own =
    code && Object.hasOwn(OWN_NOTICES, code) ? OWN_NOTICES[code] : null;
  const page =
    gate.state === "ready"
      ? await listNotifications(
          publicEnv().apiBaseUrl,
          gate.accessToken,
          cursor,
        )
      : null;
  const items = page?.ok ? page.value.items : [];

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/settings/notifications" className={LINK}>
            Notification settings
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Notifications</h1>
        {own ? (
          <p
            role={own.error ? "alert" : "status"}
            data-testid="notice"
            className={
              own.error
                ? "rounded border border-red-700 bg-red-50 p-3 text-red-900"
                : "rounded border border-slate-400 bg-white p-3"
            }
          >
            {own.text}
          </p>
        ) : (
          <Notice code={code} who={who} />
        )}

        {!page || !page.ok ? (
          <p role="alert">
            We could not load your notifications.{" "}
            <Link href="/notifications" className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <section aria-labelledby="list-heading" className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="list-heading" className="text-lg font-semibold">
                {cursor ? "Older notifications" : "Latest"}
              </h2>
              {items.some((n) => !n.read) && (
                <form action={markAllReadAction}>
                  <input type="hidden" name="up_to" value={items[0].id} />
                  <button type="submit" className={SECONDARY}>
                    Mark all as read
                  </button>
                </form>
              )}
            </div>
            {items.length === 0 ? (
              <p>
                {cursor
                  ? "No older notifications."
                  : "Nothing yet. Friend requests and group changes will show up here."}
              </p>
            ) : (
              <ol className="space-y-3">
                {items.map((item) => (
                  <Item key={item.id} item={item} />
                ))}
              </ol>
            )}
            <p className="flex gap-4">
              {cursor && (
                <Link href="/notifications" className={LINK}>
                  Newest
                </Link>
              )}
              {page.value.next_cursor && (
                <Link
                  href={`/notifications?cursor=${encodeURIComponent(page.value.next_cursor)}`}
                  className={LINK}
                >
                  Older
                </Link>
              )}
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
