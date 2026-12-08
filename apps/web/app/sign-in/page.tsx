import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signIn, signInWithGoogle } from "@/app/auth/actions";
import { safeNextPath } from "@/lib/safe-redirect";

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
        <form action={signInWithGoogle}>
          <button
            type="submit"
            className="w-full rounded border border-slate-500 bg-white px-4 py-2 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Continue with Google
          </button>
        </form>
        <p className="text-center text-sm text-slate-700">or use your email</p>
        <AuthForm
          action={signIn}
          submitLabel="Sign in"
          pendingLabel="Signing in…"
          passwordAutoComplete="current-password"
          next={safeNextPath(next)}
        />
        <p>
          <Link href="/forgot-password" className="text-blue-800 underline">
            Forgot your password?
          </Link>
        </p>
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
