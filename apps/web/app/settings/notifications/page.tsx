import Link from "next/link";
import { CARD, first, LINK, PRIMARY } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  EVENT_TYPES,
  getPreferences,
  PREFERENCE_LABELS,
} from "@/lib/notifications";
import { requireProfile } from "@/lib/session";
import { savePreferencesAction } from "@/app/notifications/actions";

export const metadata = { title: "Notification settings · SlotSync" };
export const dynamic = "force-dynamic";

const NOTICES: Record<string, { error: boolean; text: string }> = {
  saved: { error: false, text: "Notification settings saved." },
  unavailable: {
    error: true,
    text: "We couldn't save that right now. Please try again.",
  },
};

export default async function NotificationSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireProfile("/settings/notifications");
  const code = first((await searchParams).notice);
  const notice = code && Object.hasOwn(NOTICES, code) ? NOTICES[code] : null;
  const prefs =
    gate.state === "ready"
      ? await getPreferences(publicEnv().apiBaseUrl, gate.accessToken)
      : null;

  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/notifications" className={LINK}>
            Back to notifications
          </Link>
          <Link href="/settings/privacy" className={LINK}>
            Privacy
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Notification settings</h1>
        {notice && (
          <p
            role={notice.error ? "alert" : "status"}
            data-testid="notice"
            className={
              notice.error
                ? "rounded border border-red-700 bg-red-50 p-3 text-red-900"
                : "rounded border border-slate-400 bg-white p-3"
            }
          >
            {notice.text}
          </p>
        )}
        <p>
          SlotSync only notifies you inside the app, never by email or push.
          Turning something off stops new notifications of that kind; ones you
          already have stay.
        </p>
        {!prefs || !prefs.ok ? (
          <p role="alert">
            We could not load your settings.{" "}
            <Link href="/settings/notifications" className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <form action={savePreferencesAction} className={CARD}>
            <fieldset className="space-y-3">
              <legend className="text-lg font-semibold">Notify me when</legend>
              {EVENT_TYPES.map((event) => (
                <label key={event} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name={event}
                    defaultChecked={prefs.value[event]}
                  />
                  {PREFERENCE_LABELS[event]}
                </label>
              ))}
            </fieldset>
            <button type="submit" className={PRIMARY}>
              Save
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
