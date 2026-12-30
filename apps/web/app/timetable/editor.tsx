"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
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

/** A few words for a class's block; the dialog explains each in full. */
const SHORT_FLAG: Record<Flag, string> = {
  low_confidence: "hard to read",
  time_inferred: "time guessed",
  merged_span: "end time",
  unusual_time: "unusual time",
  overlap: "overlap",
  duplicate: "duplicate",
  subject_missing: "no subject",
  batch_split: "split slot",
  classroom_missing: "no room",
};

/**
 * One class opened from the week (decision 127): a native modal dialog,
 * so focus moves in and Escape closes it. The edits apply as they are
 * typed, like the rest of the list; nothing is saved until Save.
 */
function ClassDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function" && !dialog.open)
      dialog.showModal();
    else dialog.setAttribute("open", "");
    const handle = () => onClose();
    dialog.addEventListener("close", handle);
    return () => {
      dialog.removeEventListener("close", handle);
      if (dialog.open && typeof dialog.close === "function") dialog.close();
    };
  }, [onClose]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="ed-dialog-title"
      className="tt-sheet"
      onClick={(event) => {
        const dialog = event.currentTarget;
        if (event.target !== dialog) return;
        const box = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) onClose();
      }}
    >
      <div className="tt-sheet-head">
        <h2 id="ed-dialog-title">{title}</h2>
        <button
          type="button"
          className="tt-sheet-close"
          aria-label="Close"
          onClick={onClose}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
      <div className="tt-sheet-body">{children}</div>
    </dialog>
  );
}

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
  const [openKey, setOpenKey] = useState<string | null>(null);
  const closeDialog = useCallback(() => setOpenKey(null), []);
  const openIndex = rows.findIndex((row) => row.key === openKey);
  const openRow =
    openIndex >= 0 ? { row: rows[openIndex], index: openIndex } : null;
  // The week as days of classes in time order; numbers stay the list's.
  const days = useMemo(() => {
    const byDay = new Map<number, { row: DraftClass; index: number }[]>();
    rows.forEach((row, index) => {
      byDay.set(row.weekday, [
        ...(byDay.get(row.weekday) ?? []),
        { row, index },
      ]);
    });
    return [...byDay.entries()]
      .sort(([a], [b]) => a - b)
      .map(([weekday, items]) => ({
        weekday,
        items: items.sort((a, b) => a.row.start.localeCompare(b.row.start)),
      }));
  }, [rows]);

  /** "All look right" for one day (decision 127): clears its import flags. */
  function acceptDay(weekday: number) {
    setRows((current) =>
      current.map((row) =>
        row.weekday === weekday && reviewFlags(row).length > 0
          ? { ...row, flags: [] }
          : row,
      ),
    );
  }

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
        "Check the marked imported classes first: press \u201cAll look right\u201d on a day, or open a class and press \u201cLooks right\u201d. Nothing has been saved yet.",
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

  /** One class's fields, in the dialog that opens from its block. */
  function rowEditor(row: DraftClass, index: number) {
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
      <div className="ed-form">
        {checks.length > 0 && (
          <div id={checkId} className="ed-check" data-testid="import-check">
            <p className="font-semibold">Imported: please check</p>
            <ul className="list-disc pl-5">
              {checks.map((flag) => (
                <li key={flag}>{FLAG_TEXT[flag]}</li>
              ))}
            </ul>
          </div>
        )}
        {flagged && (
          <ul id={noteId} className="ed-problems">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
            {clashes.map((clash) => (
              <li key={clash}>Overlaps with {clash}.</li>
            ))}
          </ul>
        )}
        <div className="ed-fields">
          <label>
            <span>Day</span>
            <select
              aria-label={`Day for class ${n}`}
              aria-describedby={describedBy}
              value={row.weekday}
              onChange={(e) =>
                updateRow(row.key, { weekday: Number(e.target.value) })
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
          <label>
            <span>Starts</span>
            <input
              type="time"
              step={300}
              aria-label={`Start time for class ${n}`}
              value={row.start}
              onChange={(e) => updateRow(row.key, { start: e.target.value })}
              className={INPUT}
            />
          </label>
          <label>
            <span>Ends</span>
            <input
              type="time"
              step={300}
              aria-label={`End time for class ${n}`}
              value={row.end === "24:00" ? "23:59" : row.end}
              onChange={(e) => updateRow(row.key, { end: e.target.value })}
              className={INPUT}
            />
          </label>
          <label className="ed-wide">
            <span>Subject</span>
            <input
              type="text"
              maxLength={SUBJECT_MAX}
              aria-label={`Subject for class ${n}`}
              value={row.subject}
              onChange={(e) => updateRow(row.key, { subject: e.target.value })}
              className={INPUT}
            />
          </label>
          <label className="ed-wide">
            <span>Classroom</span>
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
        </div>
        <div className="ed-actions">
          {checks.length > 0 ? (
            <button
              type="button"
              aria-label={`Class ${n} looks right`}
              onClick={() => {
                updateRow(row.key, { flags: [] });
                setOpenKey(null);
              }}
              className="tt-primary"
            >
              Looks right
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setOpenKey(null)}
              className="tt-primary"
            >
              Done
            </button>
          )}
          <button
            type="button"
            aria-label={`Remove class ${n}`}
            onClick={() => {
              setRows((current) => current.filter((r) => r.key !== row.key));
              setOpenKey(null);
            }}
            className="tt-danger"
          >
            Remove
          </button>
        </div>
      </div>
    );
  }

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
          <div className="ed-week">
            {days.map(({ weekday, items }) => {
              const toCheck = items.filter(
                ({ row }) => reviewFlags(row).length > 0,
              ).length;
              const name = weekdayName(weekday);
              return (
                <section
                  key={weekday}
                  className="ed-day"
                  aria-labelledby={`ed-day-${weekday}`}
                >
                  <div className="ed-day-head">
                    <h3 id={`ed-day-${weekday}`}>{name}</h3>
                    {toCheck > 0 && (
                      <>
                        <span className="ed-badge">{toCheck} to check</span>
                        <button
                          type="button"
                          className="ed-all-right"
                          onClick={() => acceptDay(weekday)}
                        >
                          All look right{" "}
                          <span className="sr-only">on {name}</span>
                        </button>
                      </>
                    )}
                  </div>
                  <ol className="ed-classes" data-testid="editor-rows">
                    {items.map(({ row, index }) => {
                      const problems = rowProblems(row);
                      const clashes = conflicts.get(index) ?? [];
                      const checks = reviewFlags(row);
                      const state =
                        problems.length > 0 || clashes.length > 0
                          ? "problem"
                          : checks.length > 0
                            ? "check"
                            : undefined;
                      return (
                        <li key={row.key}>
                          <button
                            type="button"
                            className="ed-class"
                            data-state={state}
                            data-testid="editor-row"
                            onClick={() => setOpenKey(row.key)}
                          >
                            <span className="ed-time">
                              {row.start || "--:--"}–{row.end || "--:--"}
                            </span>{" "}
                            <strong>{row.subject || "No subject"}</strong>{" "}
                            {row.classroom && <span>{row.classroom}</span>}{" "}
                            {state && (
                              <span className="ed-state">
                                {state === "problem"
                                  ? clashes.length > 0
                                    ? "Overlaps another class"
                                    : problems[0]
                                  : `Check: ${checks.map((f) => SHORT_FLAG[f]).join(", ")}`}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>
        )}
      </section>

      {openRow && (
        <ClassDialog
          key={openRow.row.key}
          title={describe(openRow.row) || "Class"}
          onClose={closeDialog}
        >
          {rowEditor(openRow.row, openRow.index)}
        </ClassDialog>
      )}

      <section aria-labelledby="add-heading" className="ed-add">
        <h2 id="add-heading" className={HEADING}>
          Add a class
        </h2>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Days</legend>
          <div className="ed-chips">
            {WEEKDAYS.map((day, index) => (
              <label key={day} className="ed-chip">
                <input
                  type="checkbox"
                  aria-label={day}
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
                <span aria-hidden="true">{day.slice(0, 3)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="ed-fields">
          <label>
            <span>Starts</span>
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
          <label>
            <span>Ends</span>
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
          <label className="ed-wide">
            <span>Subject</span>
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
          <label className="ed-wide">
            <span>Classroom (optional)</span>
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
        <button type="button" onClick={addClass} className="tt-primary">
          Add class
        </button>
      </section>

      <div className="ed-savebar">
        <button
          type="button"
          disabled={pending}
          onClick={() => save(false)}
          className="tt-secondary"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => save(true)}
          className="tt-primary"
        >
          Save and confirm complete
        </button>
      </div>
    </div>
  );
}
