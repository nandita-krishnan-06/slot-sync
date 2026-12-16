import Link from "next/link";
import { AuthForm } from "@/app/auth/auth-form";
import { signInWithGoogle, signUp } from "@/app/auth/actions";
import { BUTTON_SECONDARY, LINK, TITLE } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Create an account · SlotSync" };

export default function SignUpPage() {
  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className={TITLE}>Create an account</h1>
        <p className="text-ink-quiet">
          Any email address works. A university address is not required.
        </p>
        <form action={signInWithGoogle}>
          <SubmitButton className={`${BUTTON_SECONDARY} w-full`}>
            Continue with Google
          </SubmitButton>
        </form>
        <p className="text-center text-sm text-ink-quiet">or use your email</p>
        <AuthForm
          action={signUp}
          submitLabel="Create account"
          pendingLabel="Creating account…"
          passwordAutoComplete="new-password"
          minPasswordLength={10}
        />
        <p>
          Already have an account?{" "}
          <Link href="/sign-in" className={LINK}>
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
