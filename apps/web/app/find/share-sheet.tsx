"use client";

import { useRef, useState } from "react";
import type { SearchResult, SearchWindow } from "@/lib/find";
import { buildWindowShareText, whatsAppHref } from "@/lib/share";

/**
 * Share for one time (Task 037b). The button opens a sheet that slides up
 * from the bottom and shows the exact message before anything is sent
 * (requirement 4). Nothing goes to SlotSync: the text is built here from
 * the result on screen. Names stay out unless you tick Include names.
 * A native dialog gives focus trapping, Escape and the dimmed page.
 */
export function ShareSheet({
  result,
  window,
  label,
}: {
  result: SearchResult;
  window: SearchWindow;
  /** The time in words, for the button's accessible name. */
  label: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [includeNames, setIncludeNames] = useState(false);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const text = buildWindowShareText(result, window, { includeNames });
  const others = result.participants.filter((p) => !p.me).length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className="find-share-button"
        aria-label={`Share ${label}`}
        onClick={() => {
          setStatus("idle");
          dialog.current?.showModal();
        }}
      >
        Share
      </button>
      <dialog
        ref={dialog}
        className="find-sheet"
        aria-labelledby={`share-${Date.parse(window.start)}`}
        onClick={(event) => {
          // A click on the dimmed backdrop lands on the dialog itself.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="find-sheet-body">
          <span className="find-sheet-grip" aria-hidden="true" />
          <h2
            id={`share-${Date.parse(window.start)}`}
            className="text-xl font-bold"
          >
            Share this time
          </h2>
          <p className="text-sm font-semibold text-ink-quiet">
            This exact message will be shared:
          </p>
          <p className="find-sheet-text" aria-live="polite">
            {text}
          </p>
          {others > 0 && (
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="checkbox"
                className="size-5 accent-accent"
                checked={includeNames}
                onChange={(event) => {
                  setIncludeNames(event.target.checked);
                  setStatus("idle");
                }}
              />
              Include names
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <a
              href={whatsAppHref(text)}
              target="_blank"
              rel="noopener noreferrer"
              className="find-sheet-action find-sheet-whatsapp"
            >
              Send on WhatsApp
            </a>
            <button
              type="button"
              onClick={copy}
              className="find-sheet-action find-sheet-copy"
            >
              {status === "copied" ? "Copied" : "Copy text"}
            </button>
          </div>
          <p role="status" className="text-sm text-ink-quiet">
            {status === "copied" && "Text copied."}
            {status === "failed" &&
              "Couldn't copy. Select the text and copy it."}
          </p>
          <button
            type="button"
            className="find-sheet-close"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
