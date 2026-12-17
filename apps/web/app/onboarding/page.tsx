import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { OnboardingWizard } from "./wizard";
import { signOut } from "@/app/auth/actions";
import { BUTTON_SECONDARY, LINK } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Set up your profile · SlotSync" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string | string[] }>;
}) {
  const viewer = await getViewer();
  const newFromGoogle = (await searchParams).new === "google";
  if (viewer.state === "signed-out") redirect("/sign-in?next=/onboarding");
  if (viewer.state === "ready" && viewer.me.profile) redirect("/home");

  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-lg">
        {viewer.state === "unavailable" ? (
          <p role="alert">
            We could not load your account right now.{" "}
            <a href="/onboarding" className={LINK}>
              Try again
            </a>
          </p>
        ) : (
          <>
            {newFromGoogle ? (
              <div role="status" className="mb-6 space-y-2">
                <p>
                  We didn&apos;t find a SlotSync account for that Google
                  account, so we started a new one. Meant to use another
                  account? Sign out and try again.
                </p>
                <form action={signOut}>
                  <SubmitButton className={BUTTON_SECONDARY}>
                    Sign out
                  </SubmitButton>
                </form>
              </div>
            ) : null}
            <OnboardingWizard />
          </>
        )}
      </div>
    </main>
  );
}
