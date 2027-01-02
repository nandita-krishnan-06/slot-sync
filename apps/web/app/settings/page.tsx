import Link from "next/link";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { signOut } from "@/app/auth/actions";
import { PersonPanel } from "@/app/people/panel";
import { first } from "@/app/people/ui";
import { MotionSwitch } from "@/components/motion-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { SubmitButton } from "@/components/ui/submit-button";
import { AccountUnavailable } from "@/components/account-unavailable";
import { publicEnv } from "@/lib/env";
import { MOTION_COOKIE, parseMotion } from "@/lib/motion";
import { EVENT_TYPES, getPreferences } from "@/lib/notifications";
import { getPrivacy } from "@/lib/privacy";
import { requireProfileAnd } from "@/lib/session";
import { parseTheme, THEME_COOKIE } from "@/lib/theme";

export const metadata = { title: "Settings · SlotSync" };
export const dynamic = "force-dynamic";

const THEME_TEXT = { light: "Light", dark: "Dark", system: "Match device" };
const MOTION_TEXT = { system: "Match device", on: "On", off: "Off" };
const SHEETS = { appearance: "Appearance", motion: "Motion" } as const;
type Sheet = keyof typeof SHEETS;

const ICONS = {
  privacy: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  notifications:
    "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0",
  appearance:
    "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2",
  motion: "M2 12c3-6 5-6 8 0s5 6 8 0 3-4 4-2",
  account: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11",
};

function RowIcon({ d }: { d: string }) {
  return (
    <span className="st-tile" aria-hidden="true">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={d} />
      </svg>
    </span>
  );
}

function Row({
  href,
  hue,
  icon,
  title,
  detail,
  scroll,
}: {
  href: string;
  hue: string;
  icon: string;
  title: string;
  detail: ReactNode;
  scroll?: boolean;
}) {
  return (
    <li>
      <Link href={href} className="st-row" data-hue={hue} scroll={scroll}>
        <RowIcon d={icon} />
        <span className="st-row-text">
          <strong>{title}</strong>{" "}
          {detail ? <span className="st-row-detail">{detail}</span> : null}
        </span>
        <span className="st-chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    </li>
  );
}

/**
 * Settings (Task 037f, milestone 19 approved design): one list of rows,
 * each with a picture and what it is set to now. Privacy, Notifications
 * and Account open their own pages; Appearance and Motion open a sheet
 * here, addressed by ?sheet=, so Back closes it.
 */
export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const api = publicEnv().apiBaseUrl;
  const { gate, data } = await requireProfileAnd("/settings", (token) =>
    Promise.all([getPrivacy(api, token), getPreferences(api, token)]),
  );
  if (gate.state === "unavailable") {
    return (
      <main className="st">
        <h1 className="pp-title st-title">Settings</h1>
        <AccountUnavailable href="/settings" linkClassName="pp-link" />
      </main>
    );
  }
  const [privacy, prefs] = data ?? [null, null];
  const jar = await cookies();
  const theme = parseTheme(jar.get(THEME_COOKIE)?.value);
  const motion = parseMotion(jar.get(MOTION_COOKIE)?.value);
  const asked = first((await searchParams).sheet);
  const sheet: Sheet | null =
    asked && Object.hasOwn(SHEETS, asked) ? (asked as Sheet) : null;

  const privacyText = privacy?.ok
    ? privacy.value.default_visibility === "full"
      ? "Friends see your full timetable"
      : "Friends see only when you're free or busy"
    : "Who sees your timetable and photo";
  const onCount = prefs?.ok
    ? EVENT_TYPES.filter((event) => prefs.value[event]).length
    : null;
  const notificationText =
    onCount === null
      ? "What SlotSync tells you about"
      : onCount === EVENT_TYPES.length
        ? "All on"
        : onCount === 0
          ? "All off"
          : `${onCount} of ${EVENT_TYPES.length} on`;

  return (
    <main className="st">
      <h1 className="pp-title st-title">Settings</h1>
      <ul className="st-list">
        <Row
          href="/settings/privacy"
          hue="lavender"
          icon={ICONS.privacy}
          title="Privacy"
          detail={privacyText}
        />
        <Row
          href="/settings/notifications"
          hue="sand"
          icon={ICONS.notifications}
          title="Notifications"
          detail={notificationText}
        />
        <Row
          href="/settings?sheet=appearance"
          hue="blue"
          icon={ICONS.appearance}
          title="Appearance"
          detail={THEME_TEXT[theme]}
          scroll={false}
        />
        <Row
          href="/settings?sheet=motion"
          hue="coral"
          icon={ICONS.motion}
          title="Motion"
          detail={MOTION_TEXT[motion]}
          scroll={false}
        />
        <Row
          href="/settings/account"
          hue="sage"
          icon={ICONS.account}
          title="Account"
          detail="Password, delete account"
        />
        <li>
          <form action={signOut}>
            <SubmitButton className="st-row st-out">
              <RowIcon d={ICONS.out} />
              <span className="st-row-text">
                <strong>Sign out</strong>
              </span>
            </SubmitButton>
          </form>
        </li>
      </ul>

      {sheet && (
        <PersonPanel
          closeHref="/settings"
          label={SHEETS[sheet]}
          className="pp-panel st-panel"
        >
          <div className="st-sheet">
            <h2 className="pp-modal-title">{SHEETS[sheet]}</h2>
            {sheet === "appearance" ? <ThemeSwitch /> : <MotionSwitch />}
          </div>
        </PersonPanel>
      )}
    </main>
  );
}
