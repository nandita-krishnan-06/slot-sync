"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { Icon, type IconName } from "@/components/icons";

/**
 * The four primary destinations, in the order NAV-01 fixes: Home,
 * Timetable, Find a Slot, People (Task 033 plan D6). One list: a bottom
 * bar on phones and the Common Ground rail from medium widths (Task 034b,
 * plan D5). The current destination has aria-current, a heavier weight
 * and an underline, never colour alone; the organic coral marker is extra.
 */

export const DESTINATIONS = [
  { href: "/home", label: "Home", icon: "home", match: ["/home"] },
  {
    href: "/timetable",
    label: "Timetable",
    icon: "book",
    match: ["/timetable"],
  },
  { href: "/find", label: "Find a Slot", icon: "find", match: ["/find"] },
  // People holds friends, groups and requests (D7).
  {
    href: "/people",
    label: "People",
    icon: "people",
    match: ["/people", "/groups"],
  },
] as const satisfies readonly {
  href: string;
  label: string;
  icon: IconName;
  match: readonly string[];
}[];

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

const LAST_PLACE = "slotsync-nav-place";

/**
 * Lets the marker travel between destinations instead of appearing.
 *
 * Each area has its own layout, so the navigation mounts afresh on every
 * move. Before the first paint this puts the marker back at the previous
 * place (kept in sessionStorage) with no transition, then lets the CSS
 * transition carry it to the new one. It only touches the DOM, so React
 * state is unaffected. Reduced motion turns the move into a jump through
 * the global rule in globals.css.
 */
export function PrimaryNav() {
  const active = activeDestination(usePathname());
  const place = DESTINATIONS.findIndex((d) => d.href === active);
  const list = useRef<HTMLUListElement>(null);
  const marker = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    let previous = -1;
    try {
      previous = Number(sessionStorage.getItem(LAST_PLACE) ?? -1);
      if (place >= 0) sessionStorage.setItem(LAST_PLACE, String(place));
    } catch {
      // Storage can be unavailable; the marker then simply appears.
    }
    const ul = list.current;
    const li = marker.current;
    if (!ul || !li || place < 0 || previous === place) return;
    if (!(previous >= 0 && previous < DESTINATIONS.length)) return;
    li.style.transition = "none";
    ul.style.setProperty("--place", String(previous));
    void li.getBoundingClientRect(); // Commit the old place before moving.
    li.style.transition = "";
    ul.style.setProperty("--place", String(place));
  }, [place]);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 bg-rail pb-[env(safe-area-inset-bottom)] text-on-rail md:static md:flex-1 md:bg-transparent md:pb-0"
    >
      <ul
        ref={list}
        className="relative grid grid-cols-4 md:mt-[clamp(2rem,10vh,7rem)] md:ml-5 md:block md:border-l md:border-on-rail-quiet/50"
        style={{ "--place": Math.max(0, place) } as CSSProperties}
      >
        {place >= 0 && (
          <li
            ref={marker}
            aria-hidden="true"
            data-testid="nav-marker"
            className="pointer-events-none absolute top-0 left-0 h-1 w-1/4 translate-x-[calc(var(--place)*100%)] transition-transform duration-500 ease-[cubic-bezier(0.22,1.3,0.35,1)] md:h-14 md:w-auto md:translate-x-0 md:translate-y-[calc(var(--place)*100%)]"
          >
            <span className="mx-auto block h-1 w-7 rounded-[0_0_60%_60%] bg-coral md:absolute md:top-[1.15rem] md:-left-[5px] md:h-5 md:w-[9px] md:rounded-[58%_32%_55%_40%]" />
          </li>
        )}
        {DESTINATIONS.map((destination) => {
          const current = active === destination.href;
          return (
            <li key={destination.href}>
              <Link
                href={destination.href}
                aria-current={current ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-on-rail md:flex-row md:justify-start md:gap-3 md:px-4 md:text-sm ${
                  current
                    ? "font-extrabold text-on-rail"
                    : "font-medium text-on-rail-quiet hover:text-on-rail"
                }`}
              >
                <Icon name={destination.icon} />
                <span
                  className={
                    current
                      ? "underline decoration-coral decoration-2 underline-offset-[5px]"
                      : undefined
                  }
                >
                  {destination.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
