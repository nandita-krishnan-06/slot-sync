import type { ReactNode } from "react";

const TONES = {
  error: "border-danger bg-danger-surface",
  success: "border-success bg-success-surface",
  warning: "border-warning bg-warning-surface",
  info: "border-indigo bg-sheet",
} as const;

/**
 * A message about the page's state (Task 034c). The tone shows as a
 * coloured rule and wash, and the words carry the meaning, so colour is
 * never the only cue. Errors use role="alert"; everything else is a
 * polite status.
 */
export function Callout({
  tone,
  children,
  testId,
}: {
  tone: keyof typeof TONES;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-testid={testId}
      className={`rounded-r-control border-l-4 px-4 py-3 text-ink ${TONES[tone]}`}
    >
      {children}
    </div>
  );
}
