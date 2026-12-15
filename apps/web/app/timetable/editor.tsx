"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { DANGER, LINK, PRIMARY, SECONDARY } from "@/app/people/ui";
import {
  FLAG_TEXT,
  toImportedDrafts,
  type Flag,
  type ProposedClass,
} from "@/lib/extraction";
import {
  CLASSROOM_MAX,
  findOverlaps,
  MAX_CLASSES,
  rowProblems,
  SUBJECT_MAX,
  toClassInputs,
  toDraft,
  WEEKDAYS,
  weekdayName,
  type DraftClass,
  type TimetableClass,
} from "@/lib/timetable";
import { saveClassesAction } from "./actions";
import { ImportPanel, type ImportMode } from "./import";
import { HEADING, INPUT_INLINE } from "@/components/ui";

const INPUT = INPUT_INLINE;

type NewClass = {
  days: number[];
  start: string;
  end: string;
  subject: string;
  classroom: string;
};

/** Flags the person must look at before saving. A missing classroom is
 * not one: classrooms are optional and an empty box already shows it. */
const reviewFlags = (row: DraftClass): Flag[] =>
  (row.flags ?? []).filter((flag) => flag !== "classroom_missing");

const EMPTY: NewClass = {
  days: [],
  start: "",
  end: "",
  subject: "",
  classroom: "",
};

/**
 * Edits the whole week in the browser and saves it in one request (Task 026
 * decision D10). Unsaved changes are not facts yet, so readiness only
 * changes when the person presses Save. Overlaps and invalid rows are
 * flagged as they appear; the API checks everything again.
 */
export function TimetableEditor({
  semesterId,
  baseVersion,
  classes,
  imageImport = true,
}: {
  semesterId: string;
  baseVersion: number;
  classes: TimetableClass[];
  imageImport?: boolean;
}) {
  const nextKey = useRef(classes.length);
  const [rows, setRows] = useState<DraftClass[]>(() =>
    classes.map((c, i) => toDraft(c, `saved-${i}`)),
  );
  const [adding, setAdding] = useState<NewClass>(EMPTY);
  const [addErrors, setAddErrors] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);

  const overlaps = useMemo(() => findOverlaps(rows), [rows]);
  const conflicts = useMemo(() => {
    const map = new Map<number, number[]>();
    for (const [a, b] of overlaps) {
      map.set(a, [...(map.get(a) ?? []), b]);
      map.set(b, [...(map.get(b) ?? []), a]);
    }
    return map;
  }, [overlaps]);
  const problemRows = rows.filter((row) => rowProblems(row).length > 0).length;
  const uncheckedRows = rows.filter(
    (row) => reviewFlags(row).length > 0,
  ).length;
  const [importNote, setImportNote] = useState<string | null>(null);

  function newKey() {
    nextKey.current += 1;
    return `new-${nextKey.current}`;
  }

  function updateRow(key: string, changes: Partial<DraftClass>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );
  }

  function addClass() {
    const probe: DraftClass = {
      key: "probe",
      id: null,
      weekday: 1,
      start: adding.start,
      end: adding.end,
      subject: adding.subject,
      classroom: adding.classroom,
    };
    const errors = rowProblems(probe);
    if (adding.days.length === 0) errors.unshift("Choose at least one day.");
    if (rows.length + adding.days.length > MAX_CLASSES)
      errors.push(`A timetable holds at most ${MAX_CLASSES} classes.`);
    setAddErrors(errors);
    if (errors.length > 0) return;
    // One independent class per chosen day (decision D12).
    const added = [...adding.days]
      .sort((a, b) => a - b)
      .map((weekday) => ({ ...probe, key: newKey(), weekday }));
    setRows((current) => [...current, ...added]);
    setAdding({ ...EMPTY, days: [] });
  }

  function importClasses(proposed: ProposedClass[], mode: ImportMode) {
    const drafts = toImportedDrafts(proposed, newKey);
    const total = (mode === "replace" ? 0 : rows.length) + drafts.length;
    setFormError(null);
    if (total > MAX_CLASSES) {
      setImportNote(null);
      setFormError(
        `A timetable holds at most ${MAX_CLASSES} classes. Remove some classes or replace your week instead.`,
      );
    } else {
      setRows((current) =>
        mode === "replace" ? drafts : [...current, ...drafts],
      );
      setImportNote(
        `${mode === "replace" ? "Replaced your week with" : "Added"} ${drafts.length} imported ${drafts.length === 1 ? "class" : "classes"}. Check them below, then save. Nothing is saved yet.`,
      );
    }
    summaryRef.current?.focus();
  }

  function save(confirm: boolean) {
    setFormError(null);
    if (uncheckedRows > 0) {
      setFormError(
        "Check the highlighted imported classes and press \u201cLooks right\u201d on each before saving. Nothing has been saved yet.",
      );
      summaryRef.current?.focus();
      return;
    }
    if (overlaps.length > 0 || problemRows > 0) {
      setFormError(
        "Fix the highlighted classes before saving. Nothing has been saved yet.",
      );
      summaryRef.current?.focus();
      return;
    }
    startTransition(async () => {
      const result = await saveClassesAction({
        semester: semesterId,
        base_version: baseVersion,
        confirm,
        classes: toClassInputs(rows),
      });
      // Success redirects to the timetable, so only failures return here.
      setFormError(result.error);
      summaryRef.current?.focus();
    });
  }

  const describe = (row: DraftClass) =>
    `${weekdayName(row.weekday)} ${row.start}–${row.end} ${row.subject}`.trim();

  return (
    <div className="space-y-6">
      <div
        ref={summaryRef}
        tabIndex={-1}
        className="space-y-1 focus:outline-none"
        aria-live="polite"
      >
        <p data-testid="editor-summary">
          {rows.length} {rows.length === 1 ? "class" : "classes"}
          {overlaps.length > 0 &&
            ` · ${overlaps.length} ${overlaps.length === 1 ? "overlap" : "overlaps"} to fix`}
          {problemRows > 0 &&
            ` · ${problemRows} ${problemRows === 1 ? "class needs" : "classes need"} attention`}
          {uncheckedRows > 0 &&
            ` · ${uncheckedRows} imported ${uncheckedRows === 1 ? "class" : "classes"} to check`}
        </p>
        {importNote && (
          <p data-testid="import-note" className="text-ink">
            {importNote}
          </p>
        )}
        {formError && (
          <p
            role="alert"
            data-testid="editor-error"
            className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          >
            {formError}
          </p>
        )}
      </div>

      <ImportPanel
        semesterId={semesterId}
        hasRows={rows.length > 0}
        imageImport={imageImport}
        onImport={importClasses}
      />

      <section aria-labelledby="add-heading" className="space-y-3">
        <h2 id="add-heading" className={HEADING}>
          Add a class
        </h2>
        <fieldset className="space-y-1">
          <legend className="font-medium">Days</legend>
          <div className="flex flex-wrap gap-3">
            {WEEKDAYS.map((day, index) => (
              <label key={day} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={adding.days.includes(index + 1)}
                  onChange={(e) =>
                    setAdding((current) => ({
                      ...current,
                      days: e.target.checked
                        ? [...current.days, index + 1]
                        : current.days.filter((d) => d !== index + 1),
                    }))
                  }
                />
                {day}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col">
            <span className="font-medium">Starts</span>
            <input
              type="time"
              step={300}
              value={adding.start}
              onChange={(e) =>
                setAdding((current) => ({ ...current, start: e.target.value }))
              }
              className={INPUT}
            />
          </label>
          <label className="flex flex-col">
            <span className="font-medium">Ends</span>
            <input
              type="time"
              step={300}
              value={adding.end}
              onChange={(e) =>
                setAdding((current) => ({ ...current, end: e.target.value }))
              }
              className={INPUT}
            />
          </label>
          <label className="flex flex-col">
            <span className="font-medium">Subject</span>
            <input
              type="text"
              maxLength={SUBJECT_MAX}
              value={adding.subject}
              onChange={(e) =>
                setAdding((current) => ({
                  ...current,
                  subject: e.target.value,
                }))
              }
              className={INPUT}
            />
          </label>
          <label className="flex flex-col">
            <span className="font-medium">Classroom (optional)</span>
            <input
              type="text"
              maxLength={CLASSROOM_MAX}
              value={adding.classroom}
              onChange={(e) =>
                setAdding((current) => ({
                  ...current,
                  classroom: e.target.value,
                }))
              }
              className={INPUT}
            />
          </label>
        </div>
        {addErrors.length > 0 && (
          <ul role="alert" className="list-disc pl-5 text-danger">
            {addErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        <button type="button" onClick={addClass} className={SECONDARY}>
          Add class
        </button>
      </section>

      <section aria-labelledby="week-heading" className="space-y-3">
        <h2 id="week-heading" className={HEADING}>
          Your week
        </h2>
        {rows.length === 0 ? (
          <p className="text-ink-quiet">
            No classes. If you genuinely have none this semester, save and
            confirm an empty timetable.
          </p>
        ) : (
          <ol className="space-y-3" data-testid="editor-rows">
            {rows.map((row, index) => {
              const n = index + 1;
              const problems = rowProblems(row);
              const clashes = (conflicts.get(index) ?? []).map((other) =>
                describe(rows[other]),
              );
              const flagged = problems.length > 0 || clashes.length > 0;
              const checks = reviewFlags(row);
              const noteId = `row-note-${row.key}`;
              const checkId = `row-check-${row.key}`;
              const describedBy =
                [flagged ? noteId : null, checks.length > 0 ? checkId : null]
                  .filter(Boolean)
                  .join(" ") || undefined;
              return (
                <li
                  key={row.key}
                  className={`space-y-2 rounded-control border p-3 ${
                    flagged
                      ? "border-danger bg-danger-surface"
                      : checks.length > 0
                        ? "border-warning bg-warning-surface"
                        : "border-line bg-raised"
                  }`}
                  data-testid="editor-row"
                >
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="flex flex-col">
                      <span className="text-sm">Day</span>
                      <select
                        aria-label={`Day for class ${n}`}
                        aria-describedby={describedBy}
                        value={row.weekday}
                        onChange={(e) =>
                          updateRow(row.key, {
                            weekday: Number(e.target.value),
                          })
                        }
                        className={INPUT}
                      >
                        {WEEKDAYS.map((day, i) => (
                          <option key={day} value={i + 1}>
                            {day}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col">
                      <span className="text-sm">Starts</span>
                      <input
                        type="time"
                        step={300}
                        aria-label={`Start time for class ${n}`}
                        value={row.start}
                        onChange={(e) =>
                          updateRow(row.key, { start: e.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="flex flex-col">
                      <span className="text-sm">Ends</span>
                      <input
                        type="time"
                        step={300}
                        aria-label={`End time for class ${n}`}
                        value={row.end === "24:00" ? "23:59" : row.end}
                        onChange={(e) =>
                          updateRow(row.key, { end: e.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="flex flex-col">
                      <span className="text-sm">Subject</span>
                      <input
                        type="text"
                        maxLength={SUBJECT_MAX}
                        aria-label={`Subject for class ${n}`}
                        value={row.subject}
                        onChange={(e) =>
                          updateRow(row.key, { subject: e.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <label className="flex flex-col">
                      <span className="text-sm">Classroom</span>
                      <input
                        type="text"
                        maxLength={CLASSROOM_MAX}
                        aria-label={`Classroom for class ${n}`}
                        value={row.classroom}
                        onChange={(e) =>
                          updateRow(row.key, { classroom: e.target.value })
                        }
                        className={INPUT}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={`Remove class ${n}`}
                      onClick={() =>
                        setRows((current) =>
                          current.filter((r) => r.key !== row.key),
                        )
                      }
                      className={DANGER}
                    >
                      Remove
                    </button>
                  </div>
                  {checks.length > 0 && (
                    <div
                      id={checkId}
                      className="space-y-1 text-ink"
                      data-testid="import-check"
                    >
                      <p className="font-medium">Imported: please check</p>
                      <ul className="list-disc pl-5">
                        {checks.map((flag) => (
                          <li key={flag}>{FLAG_TEXT[flag]}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        aria-label={`Class ${n} looks right`}
                        onClick={() => updateRow(row.key, { flags: [] })}
                        className={SECONDARY}
                      >
                        Looks right
                      </button>
                    </div>
                  )}
                  {flagged && (
                    <ul id={noteId} className="list-disc pl-5 text-danger">
                      {problems.map((problem) => (
                        <li key={problem}>{problem}</li>
                      ))}
                      {clashes.map((clash) => (
                        <li key={clash}>Overlaps with {clash}.</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => save(false)}
          className={SECONDARY}
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => save(true)}
          className={PRIMARY}
        >
          Save and confirm complete
        </button>
        <Link href="/timetable" className={LINK}>
          Cancel
        </Link>
      </div>
    </div>
  );
}
