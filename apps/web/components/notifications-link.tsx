"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { countText, linkLabel, parseUnreadCount } from "@/lib/notifications";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
export const REFRESH_MS = 120_000;

/**
 * The Notifications link with its unread count (plan D10, D11).
 *
 * The server renders the first count. While the tab is visible the count is
 * refreshed every 2 minutes, and once when the tab becomes visible again.
 * Nothing runs while hidden, and there is no live push. The number is text,
 * not a coloured dot, and the accessible name says it in words. A failed
 * refresh keeps the last count; the link always works.
 */
export function NotificationsLink({
  initial,
  fetchImpl = (input, init) => fetch(input, init),
  className = "text-link underline",
}: {
  initial: number | null;
  fetchImpl?: typeof fetch;
  className?: string;
}) {
  const [count, setCount] = useState(initial ?? 0);
  // A fresh server render (after marking read, say) brings a new count.
  const [shown, setShown] = useState(initial);
  if (initial !== shown) {
    setShown(initial);
    if (initial !== null) setCount(initial);
  }
  const fetchRef = useRef(fetchImpl);
  const latest = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    async function refresh() {
      const seq = ++latest.current;
      try {
        const response = await fetchRef.current("/notifications/count", {
          cache: "no-store",
        });
        if (!response.ok) return;
        const next = parseUnreadCount(await response.json());
        // Only the newest answer may change the count.
        if (next !== null && seq === latest.current) setCount(next);
      } catch {
        // Keep the last count.
      }
    }
    function start() {
      clearInterval(timer);
      timer = setInterval(refresh, REFRESH_MS);
    }
    function onVisibility() {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else {
        clearInterval(timer);
      }
    }
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <Link
      href="/notifications"
      aria-label={linkLabel(count)}
      className={`inline-flex items-center gap-2 ${className} ${FOCUS}`}
    >
      {/* The space keeps the visible text "Notifications 3" inside the
          name "Notifications, 3 unread", for speech input (WCAG 2.5.3). */}
      Notifications{" "}
      {count > 0 && (
        <span
          aria-hidden="true"
          data-testid="unread-count"
          className="rounded-full bg-accent px-2 text-xs leading-5 font-semibold text-on-accent no-underline"
        >
          {countText(count)}
        </span>
      )}
    </Link>
  );
}
