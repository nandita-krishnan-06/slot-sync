"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  COVERAGE_NOTE,
  describeRemaining,
  describeUntil,
  expired,
  nextRefreshIn,
  parseFreeNow,
  serverNow,
  stillFree,
  summary,
  type FreeNow as FreeNowData,
} from "@/lib/free-now";
import type { MyDay } from "@/lib/exams";
import { BUTTON_SMALL, HEADING } from "@/components/ui";
import { TimeCanvas } from "@/components/time-canvas/time-canvas";
import { friendHue, initials } from "@/lib/find-colors";

/**
 * Home's Free Right Now section (Task 031d; NOW-01 to NOW-03, AC-20, AC-21).
 *
 * The server renders the first answer. This component then refreshes it
 * while the page is visible: at the next known change, every 5 minutes, on
 * return to the tab, and with backoff after failures (plan D5). How it stays
 * honest (D6, D7):
 * - every answer replaces the whole list, so a friend who unfriended or
 *   blocked the viewer disappears as soon as the answer arrives;
 * - only the newest request may change the list; older ones are aborted
 *   and ignored if they still answer;
 * - each friend disappears at their own free-until, refreshed or not;
 * - after 10 minutes without a successful refresh the list is hidden.
 */

const LINK =
  "text-link underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const BUTTON = BUTTON_SMALL;
const TICK_MS = 15_000;
const FOCUS_REFRESH_AFTER_MS = 60_000;

type Snapshot = { data: FreeNowData; receivedAt: number };

export function FreeNow({
  initial,
  timeZone,
  day = null,
  list = null,
  clock = () => performance.now(),
  fetchImpl = (input, init) => fetch(input, init),
}: {
  initial: FreeNowData | null;
  timeZone: string;
  /** Today from GET /me/day, drawn on the Time Canvas above this list. */
  day?: MyDay | null;
  /** Today in words, folded under the canvas ("Show as list"). */
  list?: React.ReactNode;
  /** A monotonic clock in milliseconds; injectable for tests. */
  clock?: () => number;
  fetchImpl?: typeof fetch;
}) {
  const [snap, setSnap] = useState<Snapshot | null>(() =>
    initial ? { data: initial, receivedAt: clock() } : null,
  );
  const [failures, setFailures] = useState(initial ? 0 : 1);
  const [checking, setChecking] = useState(false);
  const [visible, setVisible] = useState(true);
  const [, setTick] = useState(0);
  const router = useRouter();
  const latest = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const clockRef = useRef(clock);
  const fetchRef = useRef(fetchImpl);
  const snapRef = useRef(snap);
  useEffect(() => {
    snapRef.current = snap;
  }, [snap]);

  const refresh = useCallback(async () => {
    const seq = ++latest.current;
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setChecking(true);
    let next: FreeNowData | null = null;
    let signedOut = false;
    try {
      const response = await fetchRef.current("/home/free-now", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.status === 401) signedOut = true;
      else if (response.ok) next = parseFreeNow(await response.json());
    } catch {
      // Network failure or aborted: treated as a transient failure below.
    }
    if (seq !== latest.current) return; // a newer request owns the state
    inFlight.current = null;
    setChecking(false);
    if (signedOut) {
      router.push("/sign-in?next=%2Fhome");
      return;
    }
    if (next) {
      setSnap({ data: next, receivedAt: clockRef.current() });
      setFailures(0);
    } else {
      setFailures((n) => n + 1);
    }
  }, [router]);

  // The next scheduled refresh, rescheduled after every answer.
  useEffect(() => {
    if (!visible) return;
    const elapsed = snap ? clockRef.current() - snap.receivedAt : 0;
    const timer = setTimeout(
      refresh,
      nextRefreshIn(snap?.data ?? null, elapsed, failures),
    );
    return () => clearTimeout(timer);
  }, [snap, failures, visible, refresh]);

  // Re-render while visible, so countdowns fall and expired claims go.
  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(timer);
  }, [visible]);

  // Pause while hidden; look again on return.
  useEffect(() => {
    const onVisibility = () => {
      const shown = document.visibilityState === "visible";
      setVisible(shown);
      if (shown) void refresh();
    };
    const onFocus = () => {
      const current = snapRef.current;
      if (
        !current ||
        clockRef.current() - current.receivedAt > FOCUS_REFRESH_AFTER_MS
      )
        void refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      inFlight.current?.abort();
    };
  }, [refresh]);

  const retry = (
    <button type="button" className={BUTTON} onClick={() => void refresh()}>
      Try again
    </button>
  );

  // What the Time Canvas draws: the same friends as the list, or none
  // when the list is hidden (plan D6: the canvas shows only this data).
  let canvasNow: number | null = null;
  let canvasFree: ReturnType<typeof stillFree> = [];
  let checkedAtText: string | null = null;

  let body: React.ReactNode;
  if (!snap) {
    body = (
      <p role="alert" className="space-x-2">
        <span>We couldn&apos;t check who&apos;s free right now.</span>
        {checking ? <span>Checking…</span> : retry}
      </p>
    );
  } else {
    const elapsed = clock() - snap.receivedAt;
    const checkedAt = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(Date.parse(snap.data.observed_at));
    if (expired(elapsed)) {
      body = (
        <p role="alert" className="space-x-2">
          <span>
            We can&apos;t confirm who&apos;s free right now. Last checked at{" "}
            {checkedAt}.
          </span>
          {checking ? <span>Checking…</span> : retry}
        </p>
      );
    } else {
      const now = serverNow(snap.data, elapsed);
      const free = stillFree(snap.data, elapsed);
      canvasNow = now;
      canvasFree = free;
      checkedAtText = checkedAt;
      body = (
        <>
          <p aria-live="polite" data-testid="free-now-summary">
            {summary(snap.data.friend_count, free.length)}
          </p>
          {snap.data.friend_count === 0 && (
            <p>
              <Link href="/people" className={LINK}>
                Look for friends to add
              </Link>
            </p>
          )}
          {free.length > 0 && (
            <ul className="home-people" data-testid="free-now-list">
              {free.map((friend, i) => (
                <li
                  key={friend.username}
                  className="home-person"
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <span
                    className="home-face"
                    data-hue={friendHue(i)}
                    aria-hidden="true"
                  >
                    {initials(friend.display_name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/people/${friend.username}`}
                      className="home-person-name"
                    >
                      {friend.display_name}
                    </Link>
                    <span className="block text-sm text-ink-quiet">
                      {describeUntil(friend, now, timeZone)}
                      {friend.reason !== "horizon" &&
                        ` · ${describeRemaining(friend, now)}`}
                      {friend.reason === "coverage_end" &&
                        ` (${COVERAGE_NOTE})`}
                    </span>
                  </span>
                  <Link
                    href={`/find?with=${encodeURIComponent(friend.username)}`}
                    className="home-person-find"
                    aria-label={`Find a time with ${friend.display_name}`}
                  >
                    Find a time
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="space-x-2 text-sm text-ink-quiet">
            <span>
              Based on timetables, checked at {checkedAt}.
              {failures > 0 && " Couldn't refresh."}
            </span>
            {checking ? <span>Checking…</span> : failures > 0 && retry}
          </p>
        </>
      );
    }
  }

  const section = (
    <section
      aria-labelledby="free-now-heading"
      className="home-panel space-y-3"
      data-testid="free-now"
    >
      <h2 id="free-now-heading" className={HEADING}>
        Free right now
      </h2>
      {body}
    </section>
  );
  if (!day) return section;
  return (
    <>
      <TimeCanvas
        day={day}
        nowMs={canvasNow}
        free={canvasFree}
        stale={failures > 0 && canvasFree.length > 0}
        checkedAt={checkedAtText}
      >
        {list}
      </TimeCanvas>
      {section}
    </>
  );
}
