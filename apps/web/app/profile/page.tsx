import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { requireProfile } from "@/lib/session";
import { changePassword } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";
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
            <p>
              <Link
                href="/settings/privacy"
                className="text-blue-800 underline"
              >
                Privacy settings: choose what friends see of your timetable
              </Link>
            </p>
            <section
              aria-labelledby="password-heading"
              className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="password-heading" className="text-lg font-semibold">
                Set or change password
              </h2>
              <p className="text-slate-700">
                If you signed up with Google, setting a password lets you also
                sign in with your email and password.
              </p>
              <PasswordForm
                action={changePassword}
                mode="new-password"
                submitLabel="Save password"
                pendingLabel="Saving…"
              />
            </section>
          </>
        )}
      </div>
    </main>
  );
}
