"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  /** Shown instead of the label while the form is being sent. */
  pendingLabel?: ReactNode;
};

/**
 * A submit button that shows the form is being sent (Task 036g). On the
 * free API host a save can take a few seconds, and a button that does not
 * react looks broken, so while the form's server action runs the button is
 * disabled, shows a spinner and announces "Working…" to screen readers.
 * Works only inside a <form> with a server action (useFormStatus).
 */
export function SubmitButton({
  children,
  pendingLabel,
  disabled,
  ...rest
}: Props) {
  const { pending } = useFormStatus();
  return (
    <>
      <button
        type="submit"
        {...rest}
        disabled={disabled || pending}
        aria-busy={pending || undefined}
      >
        {pending ? (
          <>
            <span
              aria-hidden="true"
              className="inline-block size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
            {pendingLabel ?? children}
          </>
        ) : (
          children
        )}
      </button>
      {/* Only while pending, so idle pages hold no extra status regions. */}
      {pending ? (
        <span role="status" className="sr-only">
          Working…
        </span>
      ) : null}
    </>
  );
}
