import { SettingsHead } from "../head";
import { first } from "@/app/people/ui";
import { getDeletionPreview } from "@/lib/account";
import { publicEnv } from "@/lib/env";
import { requireProfile } from "@/lib/session";
import { changePassword } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";
import { deleteAccountAction } from "./actions";
import {
  BUTTON_DANGER,
  Callout,
  HEADING,
  HINT,
  INPUT,
  LABEL,
  SECTION,
} from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Account · SlotSync" };
export const dynamic = "force-dynamic";

const NOTICES: Record<string, string> = {
  mismatch:
    "That isn't your username, so nothing was deleted. Type it exactly as shown.",
  unavailable:
    "We couldn't delete your account right now, and nothing was deleted. Please try again.",
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireProfile("/settings/account");
  const code = first((await searchParams).notice);
  const notice = code && Object.hasOwn(NOTICES, code) ? NOTICES[code] : null;
  const preview =
    gate.state === "ready"
      ? await getDeletionPreview(publicEnv().apiBaseUrl, gate.accessToken)
      : null;

  return (
    <main className="st">
      <SettingsHead title="Account" />
      <section
        aria-labelledby="password-heading"
        className={`space-y-3 ${SECTION}`}
      >
        <h2 id="password-heading" className={HEADING}>
          Set or change password
        </h2>
        <p className="text-ink-quiet">
          If you signed up with Google, setting a password lets you also sign in
          with your email and password.
        </p>
        <PasswordForm
          action={changePassword}
          mode="new-password"
          submitLabel="Save password"
          pendingLabel="Saving…"
        />
      </section>
      {notice && (
        <Callout tone="error" testId="notice">
          {notice}
        </Callout>
      )}

      {!preview || !preview.ok ? (
        <p role="alert" className="text-danger">
          Your account details are unavailable right now. Please try again
          shortly.
        </p>
      ) : (
        <section
          aria-labelledby="delete-heading"
          className={`space-y-4 ${SECTION}`}
        >
          <h2 id="delete-heading" className={HEADING}>
            Delete account
          </h2>
          <p>
            This deletes your account and everything in it straight away. It
            can&apos;t be undone.
          </p>
          <ul className="list-disc space-y-1 pl-5" data-testid="consequences">
            <li>Your profile, photo, timetables and busy blocks.</li>
            <li>
              Your friendships, friend requests, blocks and notifications.
            </li>
            <li>Your place in every group you&apos;re in.</li>
            {preview.value.owned_groups.map((group) => (
              <li key={group.id}>
                {group.heir ? (
                  <>
                    <strong>{group.name}</strong> passes to{" "}
                    {group.heir.display_name} (@{group.heir.username}), who will
                    be told they now own it.
                  </>
                ) : (
                  <>
                    <strong>{group.name}</strong> has no other members, so it
                    will be deleted.
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className={HINT}>
            Your username @{preview.value.username} becomes free for anyone to
            take. You can sign up again with the same email later, as a new
            account.
          </p>
          <form action={deleteAccountAction} className="space-y-3">
            <label htmlFor="confirm_username" className={LABEL}>
              Type your username, {preview.value.username}, to confirm
            </label>
            <input
              id="confirm_username"
              name="confirm_username"
              type="text"
              required
              maxLength={64}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={code === "mismatch" ? true : undefined}
              className={INPUT}
            />
            <SubmitButton className={BUTTON_DANGER} pendingLabel="Deleting…">
              Delete my account
            </SubmitButton>
          </form>
        </section>
      )}
    </main>
  );
}
