"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  checkImageFile,
  importError,
  IMAGE_TYPES,
  MAX_TEXT_CHARS,
  type ImportResult,
  type Proposal,
  type ProposedClass,
} from "@/lib/extraction";
import { FIRST_DOWNLOAD_MB } from "@/lib/ocr/assets";
import type { ReadingStep } from "@/lib/ocr/captions";
import { canReadImages, readImage } from "@/lib/ocr/reader";
import { extractTextAction } from "./actions";
import { ReadingShow } from "./reading-show";
import { HEADING, HINT, INPUT, LABEL } from "@/components/ui";

export type ImportMode = "add" | "replace";

type State =
  | { step: "idle" }
  | { step: "reading"; what: "image" | "text" }
  | {
      step: "browser";
      phase: ReadingStep;
      progress?: number;
      imageUrl: string | null;
    }
  | { step: "failed"; message: string }
  | { step: "read"; proposal: Proposal };

const needsCheck = (c: ProposedClass) =>
  c.flags.some((flag) => flag !== "classroom_missing");

const noSubscription = () => () => {};

/** Base64 of a blob, without the data: URL prefix. */
function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Reads a timetable photo, screenshot or pasted text into a proposal, then
 * hands the proposed classes to the editor as unsaved rows (Task 027
 * decisions D5, D12). Nothing here saves anything.
 *
 * Images are read on the student's own device (Task 038c), and only the
 * words plus a shrunk grayscale copy go to the server. `imageImport` is the
 * older server-side reading (off on the free host, decision D6); it is
 * used only where this browser can't run the reader.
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
  const [fileName, setFileName] = useState<string | null>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const ids = useId();
  const router = useRouter();
  const busy = state.step === "reading" || state.step === "browser";
  // Unknown (null) on the server, which can't tell what the browser supports.
  const supported = useSyncExternalStore(
    noSubscription,
    canReadImages,
    () => null,
  );
  const [serverOnly, setServerOnly] = useState(false);
  const browserReader = serverOnly ? false : supported;
  const abortRef = useRef<AbortController | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );
  const imagesOffered = browserReader !== false || imageImport;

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

  function dropImageUrl() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }

  async function readInBrowser(file: File) {
    const abort = new AbortController();
    abortRef.current = abort;
    dropImageUrl();
    urlRef.current = URL.createObjectURL(file);
    const imageUrl = urlRef.current;
    setState({ step: "browser", phase: "starting", imageUrl });
    const read = await readImage(
      file,
      (phase, progress) =>
        setState({ step: "browser", phase, progress, imageUrl }),
      abort.signal,
    );
    if (!read.ok) {
      dropImageUrl();
      if (read.reason === "cancelled") {
        setState({ step: "idle" });
        statusRef.current?.focus();
        return;
      }
      if (read.reason === "unsupported" && imageImport) {
        setServerOnly(true);
        return readOnServer(file);
      }
      finish({
        ok: false,
        code:
          read.reason === "unreadable"
            ? "unreadable"
            : read.reason === "unsupported"
              ? "reader_unsupported"
              : "reader_failed",
      });
      return;
    }
    setState({ step: "browser", phase: "sorting", imageUrl });
    try {
      const response = await fetch(
        `/timetable/semesters/${encodeURIComponent(semesterId)}/extract-words`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: await base64(read.image),
            width: read.width,
            height: read.height,
            words: read.words,
          }),
          signal: abort.signal,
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
      if (abort.signal.aborted) {
        setState({ step: "idle" });
        statusRef.current?.focus();
      } else finish({ ok: false, code: "unavailable" });
    } finally {
      dropImageUrl();
    }
  }

  async function readSelectedImage() {
    const file = fileRef.current?.files?.[0];
    const problem = file ? checkImageFile(file) : "no_file";
    if (problem) {
      finish({ ok: false, code: problem });
      return;
    }
    if (browserReader !== false) return readInBrowser(file!);
    if (imageImport) return readOnServer(file!);
    finish({ ok: false, code: "reader_unsupported" });
  }

  async function readOnServer(file: File) {
    setState({ step: "reading", what: "image" });
    try {
      const response = await fetch(
        `/timetable/semesters/${encodeURIComponent(semesterId)}/extract`,
        {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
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
    setFileName(null);
  }

  const proposal = state.step === "read" ? state.proposal : null;
  const found = proposal?.classes.length ?? 0;
  const toCheck = proposal?.classes.filter(needsCheck).length ?? 0;

  return (
    <section aria-labelledby={`${ids}-heading`} className="ed-import">
      <div className="space-y-1">
        <h2 id={`${ids}-heading`} className={HEADING}>
          {imagesOffered
            ? "Import from an image or pasted text"
            : "Import from pasted text"}
        </h2>
        <p className={HINT}>
          SlotSync reads the classes and shows them below as unsaved changes for
          you to check. The image or text is not stored.
        </p>
      </div>

      <div className="ed-import-ways">
        {imagesOffered ? (
          <div className="ed-way">
            <label htmlFor={`${ids}-file`} className="ed-file">
              <svg
                width="30"
                height="30"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="15" rx="3" />
                <circle cx="12" cy="12.5" r="3.5" />
                <path d="M8 5l1.5-2h5L16 5" />
              </svg>
              <strong>{fileName ?? "Choose a photo or screenshot"}</strong>
              <span>Photo or screenshot (PNG, JPEG or WebP, up to 8 MB)</span>
              <input
                id={`${ids}-file`}
                ref={fileRef}
                type="file"
                accept={IMAGE_TYPES.join(",")}
                disabled={busy}
                aria-describedby={`${ids}-file-hint`}
                onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
              />
            </label>
            <p id={`${ids}-file-hint`} className={HINT}>
              {browserReader === false
                ? "The image is read on SlotSync's server and not kept."
                : `Read on this device. Only the words and a small grayscale copy are sent, and nothing is kept. The first time downloads the reader, about ${FIRST_DOWNLOAD_MB} MB.`}
            </p>
            <button
              type="button"
              onClick={readSelectedImage}
              disabled={busy}
              className="tt-primary"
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
        <div className="ed-way">
          <label htmlFor={`${ids}-text`} className={LABEL}>
            {imagesOffered ? "Or paste your timetable" : "Paste your timetable"}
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
            className="tt-secondary"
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
        {state.step === "browser" && (
          <ReadingShow
            key={state.phase}
            step={state.phase}
            progress={state.progress}
            imageUrl={state.imageUrl}
            onCancel={() => abortRef.current?.abort()}
          />
        )}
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
                className="tt-primary"
              >
                {hasRows ? "Add to my week" : "Use these classes"}
              </button>
              {hasRows && (
                <button
                  type="button"
                  onClick={() => apply("replace")}
                  className="tt-secondary"
                >
                  Replace my week
                </button>
              )}
              <button
                type="button"
                onClick={() => setState({ step: "idle" })}
                className="tt-secondary"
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
