import "@/app/people/people.css";
import Link from "next/link";

/**
 * People holds Friends, Groups and Requests (NAV-01, Task 033 plan D7;
 * restyled as app tabs in Task 037e). Each tab is a real link. Requests
 * carries a count of requests waiting for you, in words for screen readers.
 */
export type PeopleTab = "friends" | "groups" | "requests";

const TABS: { tab: PeopleTab; href: string; label: string }[] = [
  { tab: "friends", href: "/people", label: "Friends" },
  { tab: "groups", href: "/groups", label: "Groups" },
  { tab: "requests", href: "/people?tab=requests", label: "Requests" },
];

export function PeopleTabs({
  current,
  waiting = 0,
}: {
  current: PeopleTab;
  /** Friend requests waiting for an answer. */
  waiting?: number;
}) {
  return (
    <nav aria-label="People" className="pp-tabs">
      <ul>
        {TABS.map((t) => (
          <li key={t.tab}>
            <Link
              href={t.href}
              aria-current={t.tab === current ? "page" : undefined}
            >
              {t.label}
              {t.tab === "requests" && waiting > 0 && (
                <span className="pp-count">
                  <span aria-hidden="true">{waiting}</span>
                  <span className="sr-only">, {waiting} waiting</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
