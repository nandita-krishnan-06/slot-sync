"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Shown when a page could not load the signed-in account from the API.
 *
 * The API runs on Render's free plan, which puts it to sleep after 15
 * minutes without traffic. Waking it takes about 25 to 60 seconds, but each
 * page request gives up after 8 seconds. So instead of an error straight
 * away, this says the server is waking up and quietly reloads the page's
 * data every few seconds. The first try already started the wake-up, so
 * one of the next tries usually succeeds, and this component disappears
 * along with the rest of the error state. Only after about 90 seconds does
 * it fall back to the plain error with a Try again link.
 */
export const RETRY_MS = 6000;
export const MAX_RETRIES = 15;

export function AccountUnavailable({
  href,
  linkClassName,
}: {
  /** Where "Try again" goes: the current page. */
  href: string;
  linkClassName?: string;
}) {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const waking = tries < MAX_RETRIES;

  useEffect(() => {
    if (!waking) return;
    const timer = window.setTimeout(() => {
      setTries((n) => n + 1);
      // Re-runs the page on the server; if the API answers now, the page
      // renders normally and this component unmounts.
      router.refresh();
    }, RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [tries, waking, router]);

  if (waking) {
    return (
      <p role="status">
        The SlotSync server is waking up after a quiet spell. This can take up
        to a minute, and the page will load by itself.
      </p>
    );
  }
  return (
    <p role="alert">
      We could not load your account right now.{" "}
      <a href={href} className={linkClassName}>
        Try again
      </a>
    </p>
  );
}
