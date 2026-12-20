"use client";

import { useEffect, useState } from "react";
import { captionFor, STEP_NAMES, type ReadingStep } from "@/lib/ocr/captions";
import { useMotionAllowed } from "@/lib/use-motion";

const ORDER: ReadingStep[] = ["downloading", "reading", "sorting"];

/**
 * The wait while an image is read (Task 038c): one picture per step, a
 * rotating caption and the real progress. Screen readers hear only the
 * step names (the live region in the panel); the captions are hidden from
 * them. The panel gives each step a fresh copy (key), which restarts the
 * captions. With reduced motion or Motion Off, CSS stops the animations
 * (app/globals.css) and the caption stays put.
 */
export function ReadingShow({
  step,
  progress,
  imageUrl,
  onCancel,
}: {
  step: ReadingStep;
  progress?: number;
  imageUrl: string | null;
  onCancel: () => void;
}) {
  const moving = useMotionAllowed();
  // The panel remounts this for each step, so this is when the step began.
  const [since] = useState(() => Date.now());
  const [now, setNow] = useState(since);

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [moving]);

  const at = Math.max(
    0,
    ORDER.indexOf(step === "starting" ? "downloading" : step),
  );
  const percent =
    step === "downloading" && progress !== undefined
      ? Math.round(progress * 100)
      : null;

  return (
    <div className="rd-show" data-step={step} data-testid="reading-show">
      <div className="rd-stage" aria-hidden="true">
        {(step === "starting" || step === "downloading") && (
          <div className="rd-parcel">
            <span className="rd-box" />
            <span className="rd-dot" />
            <span className="rd-dot" />
            <span className="rd-dot" />
          </div>
        )}
        {step === "reading" && (
          <div className="rd-scan">
            {imageUrl ? (
              // A local object URL of the student's own image.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="" />
            ) : (
              <span className="rd-paper" />
            )}
            <span className="rd-beam" />
          </div>
        )}
        {step === "sorting" && (
          <div className="rd-week">
            {Array.from({ length: 5 }, (_, d) => (
              <span key={d} className="rd-day">
                <i style={{ animationDelay: `${d * 140}ms` }} />
                <i style={{ animationDelay: `${d * 140 + 420}ms` }} />
              </span>
            ))}
          </div>
        )}
      </div>

      <p className="rd-step">{STEP_NAMES[step]}</p>
      <p
        className="rd-caption"
        aria-hidden="true"
        key={`${step}-${captionFor(step, now - since, moving)}`}
      >
        {captionFor(step, now - since, moving)}
      </p>

      <ol className="rd-track" aria-hidden="true">
        {ORDER.map((s, i) => (
          <li key={s} data-state={i < at ? "done" : i === at ? "now" : "later"}>
            {i === at && percent !== null && (
              <b style={{ width: `${percent}%` }} />
            )}
          </li>
        ))}
      </ol>
      {percent !== null && (
        <p className="tt-hint" aria-hidden="true">
          {percent}% downloaded
        </p>
      )}

      <button type="button" onClick={onCancel} className="tt-secondary">
        Cancel
      </button>
    </div>
  );
}
