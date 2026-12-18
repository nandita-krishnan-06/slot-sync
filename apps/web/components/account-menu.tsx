import Link from "next/link";
import { signOut } from "@/app/auth/actions";
import { MotionSwitch } from "@/components/motion-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { SubmitButton } from "@/components/ui/submit-button";
import { CloseOnLink } from "./account-menu-close";
import "./account-menu.css";

const ROW =
  "flex min-h-11 w-full items-center rounded-[0.625rem] px-3 text-sm font-semibold text-ink transition-colors duration-(--duration-quick) hover:bg-sheet focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

/** Up to two initials, from the first and last words of the name. */
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * The avatar menu (Task 037a, plan D8): Profile, Settings, Theme, Motion
 * and Sign out move out of the top bar into one menu behind your initials,
 * so the bar keeps only the bell and this button. It is an HTML popover,
 * so it works without JavaScript, and the theme and motion forms post as
 * before. Render it inside the Account navigation landmark.
 */
export function AccountMenu({
  name,
  username,
}: {
  name: string;
  username: string;
}) {
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        aria-label="Account menu"
        className="account-button grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {/* CSS writes the initials (account-menu.css), so the button's
            name is "Account menu" alone and doesn't clash with visible
            text (axe: label-content-name-mismatch). */}
        <span
          aria-hidden="true"
          data-initials={initials(name)}
          className="account-initials grid size-9 place-items-center rounded-full bg-accent text-[13px] font-extrabold text-on-accent shadow-[0_0_0_3px_var(--cg-paper),0_0_0_4px_var(--cg-line)] transition-transform duration-(--duration-snap) ease-(--ease-snap) hover:scale-105"
        />
      </button>
      <div
        id="account-menu"
        popover="auto"
        className="account-menu rounded-[1.25rem] border border-line bg-raised p-2 text-ink shadow-[0_18px_48px_-12px_rgb(41_51_69/0.35)]"
      >
        <div className="px-3 pt-2 pb-3">
          <p className="truncate font-bold">{name}</p>
          <p className="truncate text-sm text-ink-quiet">@{username}</p>
        </div>
        <ul className="grid gap-0.5">
          <li>
            <Link href="/profile" className={ROW}>
              Profile
            </Link>
          </li>
          <li>
            <Link href="/settings/privacy" className={ROW}>
              Settings
            </Link>
          </li>
        </ul>
        <div className="mt-2 grid gap-3 border-t border-line px-1 pt-3 pb-2">
          <ThemeSwitch />
          <MotionSwitch />
        </div>
        <form action={signOut} className="border-t border-line pt-1">
          <SubmitButton className={`${ROW} text-danger`}>Sign out</SubmitButton>
        </form>
        <CloseOnLink />
      </div>
    </>
  );
}
