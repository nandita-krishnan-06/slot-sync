"use client";

import { useActionState } from "react";
import type { PasswordFormState } from "./password-actions";
import { BUTTON, HINT, INPUT, LABEL } from "@/components/ui";

type Props = {
  action: (
    state: PasswordFormState,
    formData: FormData,
  ) => Promise<PasswordFormState>;
  submitLabel: string;
  pendingLabel: string;
  /** "email" asks for an address; "new-password" asks for a new password. */
  mode: "email" | "new-password";
};

/** Shared form for forgot, reset and change password. */
export function PasswordForm({
  action,
  submitLabel,
  pendingLabel,
  mode,
}: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {mode === "email" ? (
        <div className="space-y-1">
          <label htmlFor="email" className={LABEL}>
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className={INPUT}
          />
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <label htmlFor="password" className={LABEL}>
              New password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              aria-describedby="password-hint"
              className={INPUT}
            />
            <p id="password-hint" className={HINT}>
              At least 10 characters.
            </p>
          </div>
          <div className="space-y-1">
            <label htmlFor="confirm" className={LABEL}>
              Confirm new password
            </label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
              className={INPUT}
            />
          </div>
          {state.needsCode ? (
            <div className="space-y-1">
              <label htmlFor="code" className={LABEL}>
                Code from your email
              </label>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                className={INPUT}
              />
            </div>
          ) : null}
        </>
      )}
      <div aria-live="polite" role="status" className="min-h-6">
        {state.error ? <p className="text-danger">{state.error}</p> : null}
        {state.notice ? <p className="text-success">{state.notice}</p> : null}
      </div>
      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
