"use client";

import { useActionState } from "react";
import type { PasswordFormState } from "./password-actions";

const INPUT =
  "w-full rounded border border-slate-400 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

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
          <label htmlFor="email" className="block font-medium">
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
            <label htmlFor="password" className="block font-medium">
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
            <p id="password-hint" className="text-sm text-slate-700">
              At least 10 characters.
            </p>
          </div>
          <div className="space-y-1">
            <label htmlFor="confirm" className="block font-medium">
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
              <label htmlFor="code" className="block font-medium">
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
        {state.error ? <p className="text-red-800">{state.error}</p> : null}
        {state.notice ? <p className="text-green-800">{state.notice}</p> : null}
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-blue-800 px-4 py-2 font-medium text-white disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
