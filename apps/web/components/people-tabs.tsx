"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * People holds Friends, Groups and Requests (NAV-01, Task 033 plan D7).
 * Requests is a section of /people rather than a page of its own.
 */
const TABS = [
  { href: "/people", label: "Friends", active: (p: string) => p === "/people" },
  {
    href: "/groups",
    label: "Groups",
    active: (p: string) => p === "/groups" || p.startsWith("/groups/"),
  },
  { href: "/people#requests-heading", label: "Requests", active: () => false },
] as const;

export function PeopleTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="People"
      className="border-b border-slate-300 bg-white px-4"
    >
      <ul className="mx-auto flex max-w-lg gap-1">
        {TABS.map((tab) => {
          const current = tab.active(pathname);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current ? "page" : undefined}
                className={`inline-block px-3 py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 ${
                  current
                    ? "border-b-2 border-slate-950 text-slate-950"
                    : "text-slate-700 hover:text-slate-950"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
