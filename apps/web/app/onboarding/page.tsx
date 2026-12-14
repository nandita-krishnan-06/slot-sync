import { redirect } from "next/navigation";
import { getViewer } from "@/lib/session";
import { OnboardingWizard } from "./wizard";
import { LINK } from "@/components/ui";

export const metadata = { title: "Set up your profile · SlotSync" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const viewer = await getViewer();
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
          <OnboardingWizard />
        )}
      </div>
    </main>
  );
}
