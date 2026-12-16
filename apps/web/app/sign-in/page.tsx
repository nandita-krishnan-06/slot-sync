import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signIn, signInWithGoogle } from "@/app/auth/actions";
import { safeNextPath } from "@/lib/safe-redirect";
import { BUTTON_SECONDARY, LINK, TITLE } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Sign in · SlotSync" };

const MESSAGES: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Please sign in again.",
  google:
    "Google sign-in is unavailable right now. Please try again or use your email.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const message = error ? MESSAGES[error] : undefined;

  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className={TITLE}>Sign in</h1>
        {message ? (
          <p
            role="alert"
            className="rounded-control border border-danger bg-danger-surface p-3 text-danger"
          >
            {message}
          </p>
        ) : null}
        <form action={signInWithGoogle}>
          <SubmitButton className={`${BUTTON_SECONDARY} w-full`}>
            Continue with Google
          </SubmitButton>
        </form>
        <p className="text-center text-sm text-ink-quiet">or use your email</p>
        <AuthForm
          action={signIn}
          submitLabel="Sign in"
          pendingLabel="Signing in…"
          passwordAutoComplete="current-password"
          next={safeNextPath(next)}
        />
        <p>
          <Link href="/forgot-password" className={LINK}>
            Forgot your password?
          </Link>
        </p>
        <p>
          New to SlotSync?{" "}
          <Link href="/sign-up" className={LINK}>
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
