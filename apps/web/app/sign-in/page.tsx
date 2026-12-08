import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signIn } from "@/app/auth/actions";
import { safeNextPath } from "@/lib/safe-redirect";

export const metadata = { title: "Sign in · SlotSync" };

const MESSAGES: Record<string, string> = {
  link: "That sign-in link is invalid or has expired. Please sign in again.",
};

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const message = error ? MESSAGES[error] : undefined;

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className="text-3xl font-semibold">Sign in</h1>
        {message ? (
          <p
            role="alert"
            className="rounded border border-red-300 bg-red-50 p-3 text-red-900"
          >
            {message}
          </p>
        ) : null}
        <AuthForm
          action={signIn}
          submitLabel="Sign in"
          pendingLabel="Signing in…"
          passwordAutoComplete="current-password"
          next={safeNextPath(next)}
        />
        <p>
          New to SlotSync?{" "}
          <Link href="/sign-up" className="text-blue-800 underline">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
