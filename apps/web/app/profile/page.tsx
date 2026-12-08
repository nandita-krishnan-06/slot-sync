import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { requireProfile } from "@/lib/session";
import { ProfileEditor } from "./editor";

export const metadata = { title: "Your profile · SlotSync" };
export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const gate = await requireProfile("/profile");

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/home" className="text-blue-800 underline">
            Back to Home
          </Link>
        </p>
        {gate.state === "unavailable" ? (
          <>
            <h1 className="text-3xl font-semibold">Your profile</h1>
            <p role="alert">
              We could not load your profile right now.{" "}
              <a href="/profile" className="text-blue-800 underline">
                Try again
              </a>
            </p>
          </>
        ) : (
          <>
            <header className="flex items-center gap-4">
              <Avatar size={56} />
              <div>
                <h1 className="text-3xl font-semibold">Your profile</h1>
                <p className="text-slate-700">
                  Username{" "}
                  <span className="font-medium" data-testid="username">
                    @{gate.profile.username}
                  </span>{" "}
                  (permanent)
                </p>
              </div>
            </header>
            <ProfileEditor profile={gate.profile} />
          </>
        )}
      </div>
    </main>
  );
}
