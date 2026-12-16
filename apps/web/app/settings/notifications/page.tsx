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
import { CHECK, Callout, HEADING, TITLE } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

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
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-lg space-y-6">
        <p className="flex gap-4">
          <Link href="/notifications" className={LINK}>
            Back to notifications
          </Link>
          <Link href="/settings/privacy" className={LINK}>
            Privacy
          </Link>
        </p>
        <h1 className={TITLE}>Notification settings</h1>
        {notice && (
          <Callout tone={notice.error ? "error" : "success"} testId="notice">
            {notice.text}
          </Callout>
        )}
        <p>
          SlotSync only notifies you inside the app, never by email or push.
          Turning something off stops new notifications of that kind; ones you
          already have stay.
        </p>
        {!prefs || !prefs.ok ? (
          <p
            role="alert"
            className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          >
            We could not load your settings.{" "}
            <Link href="/settings/notifications" className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <form action={savePreferencesAction} className={CARD}>
            <fieldset className="space-y-3">
              <legend className={HEADING}>Notify me when</legend>
              {EVENT_TYPES.map((event) => (
                <label key={event} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    name={event}
                    defaultChecked={prefs.value[event]}
                    className={CHECK}
                  />
                  {PREFERENCE_LABELS[event]}
                </label>
              ))}
            </fieldset>
            <SubmitButton className={PRIMARY}>Save</SubmitButton>
          </form>
        )}
      </div>
    </main>
  );
}
