"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { AuthFormState } from "./actions";
import { BUTTON, HINT, INPUT, LABEL, LINK } from "@/components/ui";

type Props = {
  action: (state: AuthFormState, formData: FormData) => Promise<AuthFormState>;
  submitLabel: string;
  pendingLabel: string;
  passwordAutoComplete: "current-password" | "new-password";
  minPasswordLength?: number;
  next?: string;
};

export function AuthForm({
  action,
  submitLabel,
  pendingLabel,
  passwordAutoComplete,
  minPasswordLength,
  next,
}: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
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
      <div className="space-y-1">
        <label htmlFor="password" className={LABEL}>
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={passwordAutoComplete}
          required
          minLength={minPasswordLength}
          aria-describedby={minPasswordLength ? "password-hint" : undefined}
          className={INPUT}
        />
        {minPasswordLength ? (
          <p id="password-hint" className={HINT}>
            At least {minPasswordLength} characters.
          </p>
        ) : null}
      </div>
      <div aria-live="polite" role="status" className="min-h-6">
        {state.error ? <p className="text-danger">{state.error}</p> : null}
        {state.link ? (
          <p>
            <Link href={state.link.href} className={LINK}>
              {state.link.label}
            </Link>
          </p>
        ) : null}
        {state.notice ? <p className="text-success">{state.notice}</p> : null}
      </div>
      <button type="submit" disabled={pending} className={BUTTON}>
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
