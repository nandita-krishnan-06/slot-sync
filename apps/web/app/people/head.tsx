import Link from "next/link";
import { SubmitButton } from "@/components/ui/submit-button";

export function QrIcon() {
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
 * The header shared by the People tabs (Task 037e): the title, add a friend
 * by username, and Invite. Search always answers on /people.
 */
export function PeopleHead({
  query = "",
  inviteHref,
}: {
  query?: string;
  inviteHref: string;
}) {
  return (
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
      <Link href={inviteHref} scroll={false} className="pp-primary">
        <QrIcon />
        Invite
      </Link>
    </header>
  );
}
