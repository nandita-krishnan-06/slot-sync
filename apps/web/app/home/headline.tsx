"use client";

import { useEffect, useState } from "react";
import type { MyDay } from "@/lib/exams";
import { headline } from "@/lib/home-status";

const TICK_MS = 30_000;

/**
 * Home's big sentence about right now (Task 037c). The first render uses
 * the server's instant, so the server and the browser draw the same words;
 * after that it follows the browser's clock every 30 seconds.
 */
export function Headline({
  day,
  initialNowMs,
  greeting,
}: {
  day: MyDay | null;
  initialNowMs: number;
  /** Shown when there is nothing to say about today, e.g. "Hi, Asha". */
  greeting: string;
}) {
  const [nowMs, setNowMs] = useState(initialNowMs);
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const text = headline(day, nowMs) ?? greeting;
  return (
    <h1 className="home-headline" data-testid="home-headline">
      {text}
    </h1>
  );
}
