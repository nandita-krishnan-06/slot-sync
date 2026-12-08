import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { Avatar } from "@/components/avatar";
import { requireProfile } from "@/lib/session";

export const metadata = { title: "Home · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

const LINK =
  "text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export default async function HomePage() {
  const gate = await requireProfile("/home");

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        {gate.state === "unavailable" ? (
          <>
            <h1 className="text-3xl font-semibold">Home</h1>
            <p role="alert">
              We could not load your account right now.{" "}
              <a href="/home" className={LINK}>
                Try again
              </a>
            </p>
          </>
        ) : (
          <>
            <header className="flex items-center gap-4">
              <Avatar size={56} />
              <div>
                <h1 className="text-3xl font-semibold">
                  Hi, {gate.profile.display_name}
                </h1>
                <p className="text-slate-700">
                  <span data-testid="username">@{gate.profile.username}</span>
                  {" · "}
                  {gate.profile.university.name}
                </p>
              </div>
            </header>

            <section
              aria-labelledby="setup-heading"
              className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="setup-heading" className="text-lg font-semibold">
                Your setup
              </h2>
              <ol className="space-y-2">
                <li>
                  <span className="font-medium">Profile:</span> done
                </li>
                <li>
                  <span className="font-medium">Timetable:</span> not started.
                  Adding your timetable is coming in a later update.
                </li>
              </ol>
            </section>

            <p>
              <Link href="/profile" className={LINK}>
                View or edit your profile
              </Link>
            </p>
          </>
        )}
        <form action={signOut}>
          <button
            type="submit"
            className="rounded border border-slate-500 px-4 py-2 font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
