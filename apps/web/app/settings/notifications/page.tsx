import Link from "next/link";
import { SettingsHead } from "../head";
import { first } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  EVENT_TYPES,
  getPreferences,
  PREFERENCE_LABELS,
} from "@/lib/notifications";
import { requireProfile } from "@/lib/session";
import { savePreferencesAction } from "@/app/notifications/actions";
import { Callout } from "@/components/ui";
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
    <main className="st">
      <SettingsHead title="Notifications" />
      {notice && (
        <Callout tone={notice.error ? "error" : "success"} testId="notice">
          {notice.text}
        </Callout>
      )}
      <p className="st-lead">
        SlotSync only notifies you inside the app, never by email or push.
        Turning something off stops new notifications of that kind; ones you
        already have stay.
      </p>
      {!prefs || !prefs.ok ? (
        <p role="alert" className="st-error">
          We could not load your settings.{" "}
          <Link href="/settings/notifications" className="pp-link">
            Try again
          </Link>
        </p>
      ) : (
        <form action={savePreferencesAction} className="st-section">
          <fieldset className="st-switches">
            <legend className="st-section-title">Notify me when</legend>
            {EVENT_TYPES.map((event) => (
              <label key={event} className="st-switch">
                <span>{PREFERENCE_LABELS[event]}</span>
                <input
                  type="checkbox"
                  name={event}
                  defaultChecked={prefs.value[event]}
                  role="switch"
                />
              </label>
            ))}
          </fieldset>
          <SubmitButton className="pp-primary st-save">Save</SubmitButton>
        </form>
      )}
    </main>
  );
}
