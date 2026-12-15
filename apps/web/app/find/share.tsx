"use client";

import { useState } from "react";
import type { SearchResult } from "@/lib/find";
import { buildShareText, whatsAppHref } from "@/lib/share";
import { BUTTON_SECONDARY, HEADING, HINT } from "@/components/ui";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * Copy and WhatsApp sharing for confirmed windows (SHARE-01, AC-23). Nothing
 * is sent to SlotSync: the text is built in the browser from the result on
 * screen, and sharing creates no meeting or commitment.
 */
export function Share({ result }: { result: SearchResult }) {
  const [includeNames, setIncludeNames] = useState(false);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const text = buildShareText(result, { includeNames });

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <section aria-labelledby="share-heading" className="space-y-2">
      <h3 id="share-heading" className={HEADING}>
        Share these times
      </h3>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeNames}
          onChange={(event) => {
            setIncludeNames(event.target.checked);
            setStatus("idle");
          }}
        />
        Include names
      </label>
      <textarea
        readOnly
        value={text}
        rows={Math.min(14, text.split("\n").length + 1)}
        aria-label="Text to share"
        onFocus={(event) => event.currentTarget.select()}
        className={`w-full rounded-control border border-line bg-sheet p-2 font-mono text-sm text-ink ${FOCUS}`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copy} className={BUTTON_SECONDARY}>
          Copy text
        </button>
        <a
          href={whatsAppHref(text)}
          target="_blank"
          rel="noopener noreferrer"
          className={BUTTON_SECONDARY}
        >
          Share on WhatsApp
        </a>
      </div>
      <p role="status" className={HINT}>
        {status === "copied" && "Text copied."}
        {status === "failed" && "Couldn't copy. Select the text and copy it."}
      </p>
      <p className={HINT}>
        Sharing sends only these times. It doesn&apos;t invite anyone or book
        anything.
      </p>
    </section>
  );
}
