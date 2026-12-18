import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { requireProfile } from "@/lib/session";
import { changePassword } from "@/app/auth/password-actions";
import { PasswordForm } from "@/app/auth/password-form";
import { first } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  AUDIENCE_HINT,
  AUDIENCE_LABEL,
  PHOTO_NOTICES,
  photoUrl,
} from "@/lib/photos";
import { getPrivacy } from "@/lib/privacy";
import { removePhotoAction } from "./actions";
import { ProfileEditor } from "./editor";
import { PhotoPicker } from "./photo-picker";
import {
  BUTTON,
  BUTTON_SECONDARY,
  Callout,
  HEADING,
  LINK,
  SECTION,
  TITLE,
} from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";

export const metadata = { title: "Your profile · SlotSync" };
export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireProfile("/profile");
  const code = first((await searchParams).photo);
  const notice =
    code && Object.hasOwn(PHOTO_NOTICES, code)
      ? PHOTO_NOTICES[code as keyof typeof PHOTO_NOTICES]
      : null;
  const env = publicEnv();
  const ownPhoto =
    gate.state === "ready"
      ? photoUrl(gate.profile.photo_url, env.supabaseUrl)
      : null;
  const privacy =
    gate.state === "ready"
      ? await getPrivacy(env.apiBaseUrl, gate.accessToken)
      : null;
  const audience = privacy?.ok ? privacy.value.photo_visibility : null;

  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
        </p>
        {gate.state === "unavailable" ? (
          <>
            <h1 className={TITLE}>Your profile</h1>
            <p
              role="alert"
              className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
            >
              We could not load your profile right now.{" "}
              <a href="/profile" className={LINK}>
                Try again
              </a>
            </p>
          </>
        ) : (
          <>
            <header className="flex items-center gap-4">
              <Avatar size={56} src={ownPhoto} />
              <div>
                <h1 className={TITLE}>Your profile</h1>
                <p className="text-ink-quiet">
                  Username{" "}
                  <span className="font-medium" data-testid="username">
                    @{gate.profile.username}
                  </span>{" "}
                  (permanent)
                </p>
              </div>
            </header>
            <ProfileEditor profile={gate.profile} />
            <section
              id="photo"
              aria-labelledby="photo-heading"
              className={`space-y-4 ${SECTION}`}
            >
              <h2 id="photo-heading" className={HEADING}>
                Profile photo
              </h2>
              {notice && (
                <Callout
                  tone={notice.error ? "error" : "success"}
                  testId="photo-notice"
                >
                  {notice.text}
                </Callout>
              )}
              <div className="flex items-center gap-4">
                <Avatar size={80} src={ownPhoto} />
                <p className="text-ink-quiet">
                  {ownPhoto
                    ? "This is your photo."
                    : "You have no photo. Everyone sees the default picture."}
                </p>
              </div>
              <form
                action="/profile/photo"
                method="post"
                encType="multipart/form-data"
                className="space-y-3"
              >
                <PhotoPicker />
                <SubmitButton className={BUTTON}>
                  {ownPhoto ? "Replace photo" : "Save photo"}
                </SubmitButton>
              </form>
              {ownPhoto && (
                <form action={removePhotoAction}>
                  <SubmitButton className={BUTTON_SECONDARY}>
                    Remove photo
                  </SubmitButton>
                </form>
              )}
              <p data-testid="photo-audience">
                {audience ? (
                  <>
                    Who sees it:{" "}
                    <span className="font-medium">
                      {AUDIENCE_LABEL[audience]}
                    </span>
                    . {AUDIENCE_HINT[audience]}{" "}
                  </>
                ) : null}
                <Link href="/settings/privacy#photo" className={LINK}>
                  Change who sees your photo
                </Link>
              </p>
            </section>
            <p>
              <Link href="/settings/privacy" className={LINK}>
                Privacy settings: choose what friends see of your timetable
              </Link>
            </p>
            <section
              aria-labelledby="password-heading"
              className={`space-y-3 ${SECTION}`}
            >
              <h2 id="password-heading" className={HEADING}>
                Set or change password
              </h2>
              <p className="text-ink-quiet">
                If you signed up with Google, setting a password lets you also
                sign in with your email and password.
              </p>
              <PasswordForm
                action={changePassword}
                mode="new-password"
                submitLabel="Save password"
                pendingLabel="Saving…"
              />
            </section>
            <section
              aria-labelledby="account-heading"
              className={`space-y-3 ${SECTION}`}
            >
              <h2 id="account-heading" className={HEADING}>
                Account
              </h2>
              <p>
                <Link href="/settings/account" className={LINK}>
                  Delete your account
                </Link>
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
