import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { AccountMenu } from "@/components/account-menu";
import { AmbientBackdrop } from "@/components/ambient/ambient-backdrop";
import { PageSparks } from "@/components/ambient/page-sparks";
import { BrandMark, Wordmark } from "@/components/brand";
import { NotificationsLink } from "@/components/notifications-link";
import { PrimaryNav } from "@/components/primary-nav";
import { publicEnv } from "@/lib/env";
import { getUnreadCount } from "@/lib/notifications";
import { getAccessToken, getViewer } from "@/lib/session";

const SECONDARY =
  "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-ink-quiet transition-colors duration-(--duration-quick) hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The application shell (Task 033c for NAV-01, Common Ground styling in
 * Task 034b). On medium and wider screens a dark ink rail holds the brand
 * and the primary navigation, and a top bar holds the bell and the
 * account menu (Task 037a, plan D8: Profile, Settings, Theme, Motion and
 * Sign out). On phones the primary navigation becomes a bottom bar and
 * the brand moves into the top bar. Behind every page sits the ambient
 * layer, and clicks inside a page throw small sparks (Task 037a).
 *
 * It wraps every protected area through that area's layout.tsx. Pages
 * still check access themselves (lib/session.ts): the shell only appears
 * once the viewer is signed in with a finished profile, so sign-in,
 * onboarding and invitation previews never show it.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  // The unread count starts alongside /me rather than after it (036g).
  const token = await getAccessToken();
  const counting = token ? getUnreadCount(publicEnv().apiBaseUrl, token) : null;
  counting?.catch(() => undefined);
  const viewer = await getViewer();
  if (viewer.state !== "ready" || !viewer.me.profile || counting === null)
    return <>{children}</>;
  const unread = await counting;

  const profile = viewer.me.profile;
  return (
    <div className="relative isolate min-h-dvh bg-paper text-ink">
      <AmbientBackdrop />
      <a
        href="#content"
        className="sr-only z-40 rounded-control bg-raised px-3 py-2 text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus-visible:outline-2 focus-visible:outline-focus"
      >
        Skip to content
      </a>
      <aside className="contents md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-52 md:flex-col md:bg-rail md:text-on-rail">
        <Link
          href="/home"
          className="hidden items-center gap-2 self-start px-5 pt-8 text-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-on-rail md:flex"
        >
          <BrandMark size={30} />
          <Wordmark />
        </Link>
        <PrimaryNav />
      </aside>
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 md:ml-52">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-x-3 px-4 md:px-8">
          <Link
            href="/home"
            className="flex items-center gap-1.5 text-xl text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:hidden"
          >
            <BrandMark size={24} tone="colour" />
            <Wordmark />
          </Link>
          <nav aria-label="Account" className="ml-auto">
            <ul className="flex items-center gap-x-1 sm:gap-x-2">
              <li>
                <NotificationsLink
                  initial={unread.ok ? unread.value : null}
                  className={SECONDARY}
                />
              </li>
              <li>
                <AccountMenu
                  name={profile.display_name}
                  username={profile.username}
                />
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <div id="content" tabIndex={-1} className="pb-20 md:ml-52 md:pb-0">
        {/* Navigations wipe the new page in (Task 037a, globals.css);
            browsers without view transitions and the Motion setting's
            still states skip it. */}
        <ViewTransition>
          <PageSparks>{children}</PageSparks>
        </ViewTransition>
      </div>
    </div>
  );
}
