import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { signOut } from "@/app/auth/actions";
import { BrandMark, Wordmark } from "@/components/brand";
import { MotionSwitch } from "@/components/motion-switch";
import { NotificationsLink } from "@/components/notifications-link";
import { PrimaryNav } from "@/components/primary-nav";
import { ThemeSwitch } from "@/components/theme-switch";
import { publicEnv } from "@/lib/env";
import { getUnreadCount } from "@/lib/notifications";
import { getViewer } from "@/lib/session";
import { SubmitButton } from "@/components/ui/submit-button";

const SECONDARY =
  "inline-flex min-h-11 items-center rounded-control px-2 text-ink-quiet underline-offset-4 transition-colors duration-(--duration-quick) hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The application shell (Task 033c for NAV-01, Common Ground styling in
 * Task 034b). On medium and wider screens a dark ink rail holds the brand
 * and the primary navigation, and a top bar holds the account
 * navigation and the theme switch. On phones the primary navigation becomes a bottom bar and
 * the brand moves into the top bar.
 *
 * It wraps every protected area through that area's layout.tsx. Pages
 * still check access themselves (lib/session.ts): the shell only appears
 * once the viewer is signed in with a finished profile, so sign-in,
 * onboarding and invitation previews never show it.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready" || !viewer.me.profile) return <>{children}</>;
  const unread = await getUnreadCount(
    publicEnv().apiBaseUrl,
    viewer.accessToken,
  );

  return (
    <div className="min-h-dvh bg-paper text-ink">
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
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur-sm md:ml-52">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 pt-2 md:h-16 md:flex-nowrap md:px-8 md:pt-0">
          <Link
            href="/home"
            className="flex items-center gap-1.5 text-xl text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:hidden"
          >
            <BrandMark size={24} tone="colour" />
            <Wordmark />
          </Link>
          <nav
            aria-label="Account"
            className="order-3 -mx-2 w-full md:order-2 md:mx-0 md:ml-auto md:w-auto"
          >
            <ul className="flex flex-wrap items-center gap-x-1 text-sm sm:gap-x-2">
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
                  <SubmitButton className={SECONDARY}>Sign out</SubmitButton>
                </form>
              </li>
            </ul>
          </nav>
          <div className="order-2 ml-auto flex items-center md:order-3 md:ml-0 md:border-l md:border-line md:pl-3">
            <ThemeSwitch />
            <MotionSwitch />
          </div>
        </div>
      </header>
      <div id="content" tabIndex={-1} className="pb-20 md:ml-52 md:pb-0">
        {/* Navigations cross-fade the page (Task 034h); browsers without
            view transitions, reduced motion and Pause motion skip it. */}
        <ViewTransition>{children}</ViewTransition>
      </div>
    </div>
  );
}
