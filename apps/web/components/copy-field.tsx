"use client";

import { useState } from "react";
import { BUTTON_SMALL, FOCUS } from "@/components/ui";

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
          className={`min-w-0 flex-1 min-h-9 rounded-control border border-line bg-sheet px-3 font-mono text-sm text-ink ${FOCUS}`}
        />
        <button type="button" onClick={copy} className={BUTTON_SMALL}>
          Copy
        </button>
      </div>
      <p role="status" className="text-sm text-ink-quiet">
        {status === "copied" && "Link copied."}
        {status === "failed" && "Couldn't copy. Select the link and copy it."}
      </p>
    </div>
  );
}
