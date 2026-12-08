import { redirect } from "next/navigation";
import { signOut } from "@/app/auth/actions";
import { fetchMe } from "@/lib/api";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Home · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const supabase = await createClient();
  // getClaims() verifies the token signature; never trust getSession() alone.
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims?.sub) {
    redirect("/sign-in?next=/home");
  }

  // Only after verification: read the raw access token to forward to the API,
  // which verifies it again independently.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const result = session
    ? await fetchMe(publicEnv().apiBaseUrl, session.access_token)
    : ({ ok: false, reason: "unauthorized" } as const);

  if (!result.ok && result.reason === "unauthorized") {
    redirect("/sign-in?next=/home");
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold">Home</h1>
          <p className="text-slate-700">
            Signed in as{" "}
            <span data-testid="user-email">{String(claims.email ?? "")}</span>
          </p>
        </header>
        <section
          aria-labelledby="account-heading"
          className="space-y-2 rounded-lg border border-slate-300 bg-white p-5"
        >
          <h2 id="account-heading" className="text-lg font-semibold">
            Your account
          </h2>
          {result.ok ? (
            <dl className="space-y-1">
              <div>
                <dt className="inline font-medium">Account ID: </dt>
                <dd
                  className="inline font-mono text-sm"
                  data-testid="account-id"
                >
                  {result.me.id}
                </dd>
              </div>
              <div>
                <dt className="inline font-medium">Member since: </dt>
                <dd className="inline">
                  <time dateTime={result.me.createdAt}>
                    {new Date(result.me.createdAt).toUTCString()}
                  </time>
                </dd>
              </div>
            </dl>
          ) : (
            <p role="alert">
              We could not load your account right now.{" "}
              <a href="/home" className="text-blue-800 underline">
                Try again
              </a>
            </p>
          )}
        </section>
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
