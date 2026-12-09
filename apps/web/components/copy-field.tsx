"use client";

import { useState } from "react";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

/**
 * A read-only text field with a Copy button. The field stays selectable, so
 * copying by hand still works where the clipboard API is unavailable.
 */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <input
          readOnly
          value={value}
          aria-label={label}
          onFocus={(event) => event.currentTarget.select()}
          className={`min-w-0 flex-1 rounded border border-slate-500 bg-slate-50 px-3 py-1.5 font-mono text-sm ${FOCUS}`}
        />
        <button
          type="button"
          onClick={copy}
          className={`rounded border border-slate-500 px-3 py-1.5 font-medium ${FOCUS}`}
        >
          Copy
        </button>
      </div>
      <p role="status" className="text-sm text-slate-700">
        {status === "copied" && "Link copied."}
        {status === "failed" && "Couldn't copy. Select the link and copy it."}
      </p>
    </div>
  );
}
