import Link from "next/link";
import { Avatar } from "@/components/avatar";
import type { PersonCard } from "@/lib/people";
import {
  acceptRequestAction,
  cancelRequestAction,
  declineRequestAction,
  sendRequestAction,
  unblockAction,
} from "./actions";
import { isNoticeCode, NOTICES } from "./notices";

export const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
export const LINK = `text-blue-800 underline ${FOCUS}`;
export const PRIMARY = `rounded bg-blue-800 px-3 py-1.5 font-medium text-white ${FOCUS}`;
export const SECONDARY = `rounded border border-slate-500 px-3 py-1.5 font-medium ${FOCUS}`;
export const DANGER = `rounded bg-red-800 px-3 py-1.5 font-medium text-white ${FOCUS}`;
export const CARD = "space-y-3 rounded-lg border border-slate-300 bg-white p-5";

export type From = "search" | "person" | "notifications" | undefined;

/** One button in its own form, carrying the person's username. */
export function ActionButton({
  action,
  username,
  label,
  accessibleName,
  className = SECONDARY,
  from,
}: {
  action: (formData: FormData) => Promise<void>;
  username: string;
  label: string;
  accessibleName: string;
  className?: string;
  from?: From;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="username" value={username} />
      {from && <input type="hidden" name="from" value={from} />}
      <button type="submit" aria-label={accessibleName} className={className}>
        {label}
      </button>
    </form>
  );
}

export function PersonLine({
  person,
  link = false,
}: {
  person: { display_name: string; username: string };
  link?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar size={40} />
      <div className="min-w-0">
        <p className="truncate font-medium">
          {link ? (
            <Link href={`/people/${person.username}`} className={LINK}>
              {person.display_name}
            </Link>
          ) : (
            person.display_name
          )}
        </p>
        <p className="truncate text-slate-700">@{person.username}</p>
      </div>
    </div>
  );
}

/** The actions open to the caller for this person's relationship state. */
export function RelationshipActions({
  person,
  from,
}: {
  person: PersonCard;
  from: From;
}) {
  const name = person.display_name;
  const username = person.username;
  switch (person.relationship) {
    case "self":
      return <p className="text-slate-700">This is you.</p>;
    case "none":
      return (
        <ActionButton
          action={sendRequestAction}
          username={username}
          label="Send friend request"
          accessibleName={`Send friend request to ${name}`}
          className={PRIMARY}
          from={from}
        />
      );
    case "outgoing_request":
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-slate-700">Request sent</p>
          <ActionButton
            action={cancelRequestAction}
            username={username}
            label="Cancel request"
            accessibleName={`Cancel request to ${name}`}
            from={from}
          />
        </div>
      );
    case "incoming_request":
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-slate-700">Sent you a request</p>
          <ActionButton
            action={acceptRequestAction}
            username={username}
            label="Accept"
            accessibleName={`Accept request from ${name}`}
            className={PRIMARY}
            from={from}
          />
          <ActionButton
            action={declineRequestAction}
            username={username}
            label="Decline"
            accessibleName={`Decline request from ${name}`}
            from={from}
          />
        </div>
      );
    case "friends":
      return <p className="text-slate-700">You are friends.</p>;
    case "blocked":
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-slate-700">You have blocked this person.</p>
          <ActionButton
            action={unblockAction}
            username={username}
            label="Unblock"
            accessibleName={`Unblock ${name}`}
            from={from}
          />
        </div>
      );
  }
}

/** The result of the last action, read from the URL's known notice codes. */
export function Notice({
  code,
  who,
}: {
  code: string | undefined;
  who: string;
}) {
  if (!isNoticeCode(code)) return null;
  const notice = NOTICES[code];
  return (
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
  );
}

export function first(
  value: string | string[] | undefined,
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
