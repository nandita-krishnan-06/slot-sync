import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/auth/actions";
import { NotificationsLink } from "@/components/notifications-link";
import { PrimaryNav } from "@/components/primary-nav";
import { publicEnv } from "@/lib/env";
import { getUnreadCount } from "@/lib/notifications";
import { getViewer } from "@/lib/session";

const SECONDARY =
  "rounded px-1 py-1 text-slate-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

/**
 * The functional application shell (Task 033c, NAV-01): a top bar with the
 * secondary destinations (Notifications with its unread count, Profile,
 * Settings, Sign out) and the primary navigation. It wraps every protected
 * area through that area's layout.tsx. Pages still check access themselves
 * (lib/session.ts): the shell only appears once the viewer is signed in
 * with a finished profile, so sign-in, onboarding and invitation previews
 * never show it.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready" || !viewer.me.profile) return <>{children}</>;
  const unread = await getUnreadCount(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
  );

  return (
    <div className="min-h-dvh bg-slate-50">
      <a
        href="#content"
        className="sr-only z-30 rounded bg-white px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-300 bg-white px-4">
        <Link
          href="/home"
          className="font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          SlotSync
        </Link>
        <nav aria-label="Account">
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:text-base">
            <li>
              <NotificationsLink
                initial={unread.ok ? unread.value : null}
                className={SECONDARY}
              />
            </li>
            <li>
              <Link href="/profile" className={SECONDARY}>
                Profile
              </Link>
            </li>
            <li>
              <Link href="/settings/privacy" className={SECONDARY}>
                Settings
              </Link>
            </li>
            <li>
              <form action={signOut}>
                <button type="submit" className={SECONDARY}>
                  Sign out
                </button>
              </form>
            </li>
          </ul>
        </nav>
      </header>
      <PrimaryNav />
      <div id="content" tabIndex={-1} className="pb-20 md:pb-0 md:pl-52">
        {children}
      </div>
    </div>
  );
}
