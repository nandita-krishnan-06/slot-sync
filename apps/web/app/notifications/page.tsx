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
import { Callout, HEADING, HINT, TITLE } from "@/components/ui";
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

function Item({ item }: { item: Notification }) {
  const href = notificationHref(item);
  const name = item.username ?? "";
  return (
    <li
      className={`space-y-2 rounded-r-control border-l-4 py-3 pr-3 pl-4 ${
        item.read ? "border-line" : "border-accent bg-sheet"
      }`}
      data-testid="notification"
    >
      <p className={item.read ? "" : "font-semibold"}>
        {!item.read && <span className="mr-2 text-sm">Unread:</span>}
        {item.text}
      </p>
      <p className={HINT}>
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
            <SubmitButton className={SECONDARY}>
              {item.link === "group"
                ? "Open group"
                : item.link === "requests"
                  ? "See requests"
                  : "View profile"}
            </SubmitButton>
          </form>
        )}
        {!item.read && !item.respond && (
          <form action={markReadAction}>
            <input type="hidden" name="id" value={item.id} />
            <SubmitButton className={SECONDARY}>Mark as read</SubmitButton>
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
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/settings/notifications" className={LINK}>
            Notification settings
          </Link>
        </p>
        <h1 className={TITLE}>Notifications</h1>
        {own ? (
          <Callout tone={own.error ? "error" : "success"} testId="notice">
            {own.text}
          </Callout>
        ) : (
          <Notice code={code} who={who} />
        )}

        {!page || !page.ok ? (
          <p
            role="alert"
            className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          >
            We could not load your notifications.{" "}
            <Link href="/notifications" className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <section aria-labelledby="list-heading" className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="list-heading" className={HEADING}>
                {cursor ? "Older notifications" : "Latest"}
              </h2>
              {items.some((n) => !n.read) && (
                <form action={markAllReadAction}>
                  <input type="hidden" name="up_to" value={items[0].id} />
                  <SubmitButton className={SECONDARY}>
                    Mark all as read
                  </SubmitButton>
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
