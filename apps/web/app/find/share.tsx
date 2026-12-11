"use client";

import { useState } from "react";
import type { SearchResult } from "@/lib/find";
import { buildShareText, whatsAppHref } from "@/lib/share";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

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
      <h3 id="share-heading" className="text-lg font-semibold">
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
        className={`w-full rounded border border-slate-500 bg-slate-50 p-2 font-mono text-sm ${FOCUS}`}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={copy}
          className={`rounded border border-slate-500 px-3 py-1.5 font-medium ${FOCUS}`}
        >
          Copy text
        </button>
        <a
          href={whatsAppHref(text)}
          target="_blank"
          rel="noopener noreferrer"
          className={`rounded border border-slate-500 px-3 py-1.5 font-medium ${FOCUS}`}
        >
          Share on WhatsApp
        </a>
      </div>
      <p role="status" className="text-sm text-slate-700">
        {status === "copied" && "Text copied."}
        {status === "failed" && "Couldn't copy. Select the text and copy it."}
      </p>
      <p className="text-sm text-slate-700">
        Sharing sends only these times. It doesn&apos;t invite anyone or book
        anything.
      </p>
    </section>
  );
}
