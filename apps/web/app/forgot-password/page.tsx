import Link from "next/link";
import { requestPasswordReset } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";
import { TITLE } from "@/components/ui";

export const metadata = { title: "Reset your password · SlotSync" };

export default function ForgotPasswordPage() {
  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className={TITLE}>Reset your password</h1>
        <p className="text-ink-quiet">
          Enter your email and we&apos;ll send a link to choose a new password.
          This also works if you signed up with Google and want a password too.
        </p>
        <PasswordForm
          action={requestPasswordReset}
          mode="email"
          submitLabel="Send reset link"
          pendingLabel="Sending…"
        />
        <p className="pub-switch">
          <Link href="/sign-in">Back to sign in</Link>
        </p>
      </div>
    </main>
  );
}
