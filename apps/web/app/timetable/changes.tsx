import type { Cancellation } from "@/lib/schedule-changes";
import type { TimetableClass } from "@/lib/timetable";

/**
 * Cancellations sorted by date, each with its class (when it still exists).
 * The Changes tab (month.tsx) lists them under "Coming up".
 */
export function describeCancellations(
  cancellations: readonly Cancellation[],
  classes: readonly TimetableClass[],
) {
  const byId = new Map(classes.map((c) => [c.id, c]));
  return [...cancellations]
    .sort((a, b) =>
      a.date === b.date
        ? a.class_id.localeCompare(b.class_id)
        : a.date.localeCompare(b.date),
    )
    .map((c) => ({ ...c, klass: byId.get(c.class_id) ?? null }));
}
