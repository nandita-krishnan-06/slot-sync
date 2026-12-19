import { SubmitButton } from "@/components/ui/submit-button";
import {
  CLASSROOM_MAX,
  SUBJECT_MAX,
  toMinutes,
  weekdayName,
  type TimetableClass,
} from "@/lib/timetable";
import { deleteOneClassAction, saveOneClassAction } from "./class-actions";

/** One hour after `start`, capped at midnight. */
function anHourAfter(start: string): string {
  const m = Math.min((toMinutes(start) ?? 540) + 60, 24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/**
 * The form inside "Add a class" and "Change class" (Task 037d). Day is a
 * row of chips (radios), so there is no dropdown to open. Saving changes
 * just this class; the API keeps your readiness unless the day or the time
 * moved, as before.
 */
export function ClassSheetForm({
  semesterId,
  baseVersion,
  existing,
  day,
  at,
  days,
  retry,
}: {
  semesterId: string;
  baseVersion: number;
  existing: TimetableClass | null;
  day: number;
  at: string;
  days: number[];
  /** This sheet's address, to come back to if saving fails. */
  retry: string;
}) {
  const weekday = existing?.weekday ?? day;
  const start = existing?.start ?? at;
  const end = existing?.end ?? anHourAfter(at);
  const choices = days.includes(weekday) ? days : [...days, weekday].sort();
  return (
    <>
      <form action={saveOneClassAction} className="tt-form">
        <input type="hidden" name="semester" value={semesterId} />
        <input type="hidden" name="base_version" value={baseVersion} />
        <input type="hidden" name="retry" value={retry} />
        {existing && <input type="hidden" name="id" value={existing.id} />}
        <label className="tt-field">
          <span>Subject</span>
          <input
            name="subject"
            required
            maxLength={SUBJECT_MAX}
            defaultValue={existing?.subject ?? ""}
            autoFocus={!existing}
            autoComplete="off"
          />
        </label>
        <fieldset className="tt-field">
          <legend>Day</legend>
          <div className="tt-chips">
            {choices.map((d) => (
              <label key={d} className="tt-chip">
                <input
                  type="radio"
                  name="weekday"
                  value={d}
                  defaultChecked={d === weekday}
                  aria-label={weekdayName(d)}
                />
                <span aria-hidden="true">{weekdayName(d).slice(0, 3)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="tt-pair">
          <label className="tt-field">
            <span>Starts</span>
            <input
              type="time"
              name="start"
              required
              step={300}
              defaultValue={start}
            />
          </label>
          <label className="tt-field">
            <span>Ends</span>
            <input
              type="time"
              name="end"
              required
              step={300}
              defaultValue={end}
            />
          </label>
        </div>
        <label className="tt-field">
          <span>Classroom (optional)</span>
          <input
            name="classroom"
            maxLength={CLASSROOM_MAX}
            defaultValue={existing?.classroom ?? ""}
            autoComplete="off"
          />
        </label>
        <SubmitButton className="tt-primary">
          {existing ? "Save class" : "Add class"}
        </SubmitButton>
      </form>
      {existing && (
        <form action={deleteOneClassAction}>
          <input type="hidden" name="semester" value={semesterId} />
          <input type="hidden" name="base_version" value={baseVersion} />
          <input type="hidden" name="id" value={existing.id} />
          <SubmitButton className="tt-danger">Remove this class</SubmitButton>
        </form>
      )}
      {existing && (
        <p className="tt-sheet-note">
          Changing a class&apos;s day or time means confirming your timetable
          again. Subject and classroom changes don&apos;t.
        </p>
      )}
    </>
  );
}
