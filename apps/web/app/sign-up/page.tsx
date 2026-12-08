import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signUp } from "@/app/auth/actions";

export const metadata = { title: "Create an account · SlotSync" };

export default function SignUpPage() {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className="text-3xl font-semibold">Create an account</h1>
        <p className="text-slate-700">
          Any email address works. A university address is not required.
        </p>
        <AuthForm
          action={signUp}
          submitLabel="Create account"
          pendingLabel="Creating account…"
          passwordAutoComplete="new-password"
          minPasswordLength={10}
        />
        <p>
          Already have an account?{" "}
          <Link href="/sign-in" className="text-blue-800 underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
