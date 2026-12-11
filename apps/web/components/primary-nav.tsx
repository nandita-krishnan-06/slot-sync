"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The four primary destinations, in the order NAV-01 fixes: Home,
 * Timetable, Find a Slot, People (Task 033 plan D6). One list, styled as a
 * bottom bar on phones and a sidebar from medium widths. The current
 * destination is marked with aria-current and an underline, never colour
 * alone. Plain styling: milestone 17 restyles it without restructuring it.
 */

export const DESTINATIONS = [
  { href: "/home", label: "Home", match: ["/home"] },
  { href: "/timetable", label: "Timetable", match: ["/timetable"] },
  { href: "/find", label: "Find a Slot", match: ["/find"] },
  // People holds friends, groups and requests (D7).
  { href: "/people", label: "People", match: ["/people", "/groups"] },
] as const;

export function activeDestination(pathname: string): string | null {
  for (const destination of DESTINATIONS) {
    if (
      destination.match.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      )
    ) {
      return destination.href;
    }
  }
  return null;
}

export function PrimaryNav() {
  const active = activeDestination(usePathname());
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-300 bg-white md:inset-x-auto md:top-14 md:left-0 md:w-52 md:border-t-0 md:border-r"
    >
      <ul className="grid grid-cols-4 md:block md:space-y-1 md:p-3">
        {DESTINATIONS.map((destination) => {
          const current = active === destination.href;
          return (
            <li key={destination.href}>
              <Link
                href={destination.href}
                aria-current={current ? "page" : undefined}
                className={`flex min-h-12 items-center justify-center px-2 py-3 text-center text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 md:justify-start md:rounded-md md:px-3 md:text-left md:text-base ${
                  current
                    ? "bg-slate-100 text-slate-950 underline decoration-2 underline-offset-4"
                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-950"
                }`}
              >
                {destination.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
