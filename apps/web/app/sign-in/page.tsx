import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signIn } from "@/app/auth/actions";
import { GoogleButton } from "@/app/auth/google-button";
import { googleClientId } from "@/lib/env";
import { safeNextPath } from "@/lib/safe-redirect";
import { Callout, LINK, TITLE } from "@/components/ui";

export const metadata = { title: "Sign in · SlotSync" };

const MESSAGES: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Please sign in again.",
  google:
    "Google sign-in is unavailable right now. Please try again or use your email.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; deleted?: string }>;
}) {
  const { next, error, deleted } = await searchParams;
  const message = error ? MESSAGES[error] : undefined;

  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className={TITLE}>Sign in</h1>
        {deleted === "1" ? (
          <Callout tone="success" testId="notice">
            Your account and all its data were deleted.
          </Callout>
        ) : null}
        {message ? (
          <p
            role="alert"
            className="rounded-control border border-danger bg-danger-surface p-3 text-danger"
          >
            {message}
          </p>
        ) : null}
        <GoogleButton
          clientId={googleClientId()}
          next={safeNextPath(next)}
          intent="sign-in"
        />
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
