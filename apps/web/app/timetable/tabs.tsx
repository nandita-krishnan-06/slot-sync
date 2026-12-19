"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import type GooeyNavComponent from "@/components/react-bits/GooeyNav";
import { useThemeColours } from "@/lib/use-theme-colours";
import { TABS, type Tab } from "@/lib/timetable-board";

/** Light ink means the dark theme is showing. */
function isLight(hex: string): boolean {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return false;
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 140;
}

const href = (tab: Tab) =>
  tab === "week" ? "/timetable" : `/timetable?tab=${tab}`;

/**
 * Week, Changes and Exams (Task 037d). The pill is React Bits GooeyNav:
 * on a tap it flows to the next tab while the server renders it. Each tab
 * is a real link, so the tabs also work without JavaScript and open in a
 * new tab with a modified click.
 */
export function TimetableTabs({ current }: { current: Tab }) {
  const router = useRouter();
  const [raised, ink] = useThemeColours(["raised", "ink"]);
  // GooeyNav measures and animates in the browser, so it loads after the
  // page; the plain links below show (and work) until it arrives.
  const [GooeyNav, setGooeyNav] = useState<typeof GooeyNavComponent | null>(
    null,
  );
  useEffect(() => {
    let live = true;
    import("@/components/react-bits/GooeyNav").then((m) => {
      if (live) setGooeyNav(() => m.default);
    });
    return () => {
      live = false;
    };
  }, []);
  const items = TABS.map((t) => ({ label: t.label, href: href(t.tab) }));
  const index = TABS.findIndex((t) => t.tab === current);
  const fallback = (
    <nav aria-label="Timetable views" className="tt-tabs-plain">
      <ul>
        {TABS.map((t) => (
          <li key={t.tab}>
            <Link
              href={href(t.tab)}
              aria-current={t.tab === current ? "page" : undefined}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
  if (!GooeyNav || !raised || !ink) return fallback;
  return (
    <div className="tt-tabs">
      <GooeyNav
        label="Timetable views"
        items={items}
        activeIndex={index}
        theme={isLight(ink) ? "dark" : "light"}
        color={raised}
        activeTextColor={ink}
        size="md"
        onChange={(_, item) => {
          if (item.href)
            startTransition(() => router.push(item.href!, { scroll: false }));
        }}
      />
    </div>
  );
}
