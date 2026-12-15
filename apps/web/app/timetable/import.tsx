"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { FOCUS, PRIMARY, SECONDARY } from "@/app/people/ui";
import {
  checkImageFile,
  importError,
  IMAGE_TYPES,
  MAX_TEXT_CHARS,
  type ImportResult,
  type Proposal,
  type ProposedClass,
} from "@/lib/extraction";
import { extractTextAction } from "./actions";
import { HEADING, HINT, INPUT, LABEL } from "@/components/ui";

export type ImportMode = "add" | "replace";

type State =
  | { step: "idle" }
  | { step: "reading"; what: "image" | "text" }
  | { step: "failed"; message: string }
  | { step: "read"; proposal: Proposal };

const needsCheck = (c: ProposedClass) =>
  c.flags.some((flag) => flag !== "classroom_missing");

/**
 * Reads a timetable photo, screenshot or pasted text into a proposal, then
 * hands the proposed classes to the editor as unsaved rows (Task 027
 * decisions D5, D12). Nothing here saves anything.
 */
export function ImportPanel({
  semesterId,
  hasRows,
  imageImport = true,
  onImport,
}: {
  semesterId: string;
  hasRows: boolean;
  imageImport?: boolean;
  onImport: (classes: ProposedClass[], mode: ImportMode) => void;
}) {
  const [state, setState] = useState<State>({ step: "idle" });
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const ids = useId();
  const router = useRouter();
  const busy = state.step === "reading";

  function finish(result: ImportResult) {
    if (!result.ok && result.code === "unauthorized") {
      router.push(`/sign-in?next=${encodeURIComponent("/timetable?edit=1")}`);
      return;
    }
    setState(
      result.ok
        ? { step: "read", proposal: result.proposal }
        : { step: "failed", message: importError(result) },
    );
    statusRef.current?.focus();
  }

  async function readImage() {
    const file = fileRef.current?.files?.[0];
    const problem = file ? checkImageFile(file) : "no_file";
    if (problem) {
      finish({ ok: false, code: problem });
      return;
    }
    setState({ step: "reading", what: "image" });
    try {
      const response = await fetch(
        `/timetable/semesters/${encodeURIComponent(semesterId)}/extract`,
        {
          method: "POST",
          headers: { "Content-Type": file!.type || "application/octet-stream" },
          body: file,
        },
      );
      const body = (await response
        .json()
        .catch(() => null)) as ImportResult | null;
      finish(
        body && typeof body.ok === "boolean"
          ? body
          : { ok: false, code: "unavailable" },
      );
    } catch {
      finish({ ok: false, code: "unavailable" });
    }
  }

  async function readText() {
    if (text.trim().length === 0) {
      finish({ ok: false, code: "empty_text" });
      return;
    }
    setState({ step: "reading", what: "text" });
    try {
      finish(await extractTextAction({ semester: semesterId, text }));
    } catch {
      finish({ ok: false, code: "unavailable" });
    }
  }

  function apply(mode: ImportMode) {
    if (state.step !== "read") return;
    onImport(state.proposal.classes, mode);
    setState({ step: "idle" });
    setText("");
    if (fileRef.current) fileRef.current.value = "";
  }

  const proposal = state.step === "read" ? state.proposal : null;
  const found = proposal?.classes.length ?? 0;
  const toCheck = proposal?.classes.filter(needsCheck).length ?? 0;

  return (
    <section aria-labelledby={`${ids}-heading`} className="space-y-4">
      <div className="space-y-1">
        <h2 id={`${ids}-heading`} className={HEADING}>
          {imageImport
            ? "Import from an image or pasted text"
            : "Import from pasted text"}
        </h2>
        <p className="text-ink-quiet">
          SlotSync reads the classes and shows them below as unsaved changes for
          you to check. The image or text is not stored.
        </p>
      </div>

      <div className={imageImport ? "grid gap-4 md:grid-cols-2" : "space-y-4"}>
        {imageImport ? (
          <div className="space-y-2">
            <label htmlFor={`${ids}-file`} className={LABEL}>
              Photo or screenshot (PNG, JPEG or WebP, up to 8 MB)
            </label>
            <input
              id={`${ids}-file`}
              ref={fileRef}
              type="file"
              accept={IMAGE_TYPES.join(",")}
              disabled={busy}
              className={`block max-w-full ${FOCUS}`}
            />
            <button
              type="button"
              onClick={readImage}
              disabled={busy}
              className={SECONDARY}
            >
              Read image
            </button>
          </div>
        ) : (
          <p data-testid="image-import-off" className={HINT}>
            Reading timetable images isn&apos;t available here. Copy your
            timetable&apos;s text from your portal or spreadsheet and paste it
            here instead.
          </p>
        )}
        <div className="space-y-2">
          <label htmlFor={`${ids}-text`} className={LABEL}>
            {imageImport ? "Or paste your timetable" : "Paste your timetable"}
          </label>
          <textarea
            id={`${ids}-text`}
            value={text}
            maxLength={MAX_TEXT_CHARS}
            rows={5}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${ids}-text-hint`}
            className={`${INPUT} font-mono text-sm`}
          />
          <p id={`${ids}-text-hint`} className={HINT}>
            Copy cells from a spreadsheet or portal table, or lines like
            &ldquo;Mon 9:00-9:50 Physics (A-101)&rdquo;.
          </p>
          <button
            type="button"
            onClick={readText}
            disabled={busy}
            className={SECONDARY}
          >
            Read text
          </button>
        </div>
      </div>

      <div
        ref={statusRef}
        tabIndex={-1}
        aria-live="polite"
        className="space-y-2 focus:outline-none"
        data-testid="import-status"
      >
        {state.step === "reading" && (
          <p>
            Reading your timetable
            {state.what === "image" ? ". This can take up to 15 seconds." : "."}
          </p>
        )}
        {state.step === "failed" && (
          <p
            role="alert"
            className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          >
            {state.message}
          </p>
        )}
        {proposal && found === 0 && (
          <p className="rounded-r-control border-l-4 border-indigo bg-sheet px-4 py-3">
            We couldn&apos;t recognise a timetable in that. Nothing was added.
            Try a clearer, straight-on screenshot, paste the text, or add
            classes by hand below.
          </p>
        )}
        {proposal && found > 0 && (
          <div className="space-y-2 rounded-r-control border-l-4 border-indigo bg-sheet px-4 py-3">
            <p>
              Found {found} {found === 1 ? "class" : "classes"}
              {toCheck > 0 &&
                `. ${toCheck} ${toCheck === 1 ? "needs" : "need"} checking`}
              . Nothing is saved until you press Save.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => apply("add")}
                className={PRIMARY}
              >
                {hasRows ? "Add to my week" : "Use these classes"}
              </button>
              {hasRows && (
                <button
                  type="button"
                  onClick={() => apply("replace")}
                  className={SECONDARY}
                >
                  Replace my week
                </button>
              )}
              <button
                type="button"
                onClick={() => setState({ step: "idle" })}
                className={SECONDARY}
              >
                Discard
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
