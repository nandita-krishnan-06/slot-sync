"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Shown when a page could not load the signed-in account from the API.
 *
 * The API runs on Render's free plan, which puts it to sleep after 15
 * minutes without traffic. Waking it takes about 25 to 60 seconds. Pages
 * call the API from Vercel's servers, and Render does not reliably wake a
 * sleeping service for requests from servers: GitHub's pings mostly get an
 * instant 502 and leave it asleep (December 2026). Requests from a visitor's
 * own browser do wake it. So this sends one,
 * says the server is waking up, and reloads the page's data every few
 * seconds until a try succeeds and this component disappears along with
 * the rest of the error state. Only after about 90 seconds does it fall
 * back to the plain error with a Try again link.
 */
export const RETRY_MS = 6000;
export const MAX_RETRIES = 15;

/**
 * Asks for the public health check and ignores the answer. No token, cookie
 * or page address is sent, and "no-cors" means no CORS setup is needed.
 */
async function wakeApi(): Promise<void> {
  try {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL;
    await fetch(new URL("/api/v1/health", base), {
      mode: "no-cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
    });
  } catch {
    // The reloads below decide what to show, not this request.
  }
}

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
    void wakeApi();
  }, []);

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
