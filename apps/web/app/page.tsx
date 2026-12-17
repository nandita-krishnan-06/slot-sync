import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandMark, Wordmark } from "@/components/brand";
import { BUTTON, BUTTON_SECONDARY } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";

/**
 * The front page (Task 036f). Signed-in visitors go straight to Home.
 * Everyone else sees what SlotSync does and the two ways in. This checks
 * the session cookie only (no API call), so it loads without waiting for
 * the API. The full landing design comes with the redesign (Task 037).
 */
export default async function FrontPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims?.sub) redirect("/home");

  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-5 py-12 text-ink">
      <div className="w-full max-w-md space-y-8 text-center">
        <div className="flex items-center justify-center gap-3 text-5xl">
          <BrandMark size={48} tone="colour" />
          <h1>
            <Wordmark />
          </h1>
        </div>
        <p className="text-lg text-ink-quiet">
          See when your friends are free between classes, and find a time that
          works for everyone.
        </p>
        <nav
          aria-label="Account"
          className="flex flex-col gap-3 sm:flex-row sm:justify-center"
        >
          <Link href="/sign-up" className={BUTTON}>
            Create an account
          </Link>
          <Link href="/sign-in" className={BUTTON_SECONDARY}>
            Sign in
          </Link>
        </nav>
      </div>
    </main>
  );
}
