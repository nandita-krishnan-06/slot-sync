import { redirect } from "next/navigation";
import { resetPassword } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Choose a new password · SlotSync" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/sign-in?error=link");

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-sm space-y-6">
        <h1 className="text-3xl font-semibold">Choose a new password</h1>
        <PasswordForm
          action={resetPassword}
          mode="new-password"
          submitLabel="Save password"
          pendingLabel="Saving…"
        />
      </div>
    </main>
  );
}
