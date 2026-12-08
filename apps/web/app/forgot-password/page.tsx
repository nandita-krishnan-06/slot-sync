import Link from "next/link";
import { requestPasswordReset } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";

export const metadata = { title: "Reset your password · SlotSync" };

export default function ForgotPasswordPage() {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className="text-3xl font-semibold">Reset your password</h1>
        <p className="text-slate-700">
          Enter your email and we&apos;ll send a link to choose a new password.
          This also works if you signed up with Google and want a password too.
        </p>
        <PasswordForm
          action={requestPasswordReset}
          mode="email"
          submitLabel="Send reset link"
          pendingLabel="Sending…"
        />
        <p>
          <Link href="/sign-in" className="text-blue-800 underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
