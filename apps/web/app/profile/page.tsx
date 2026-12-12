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
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/home" className="text-blue-800 underline">
            Back to Home
          </Link>
        </p>
        {gate.state === "unavailable" ? (
          <>
            <h1 className="text-3xl font-semibold">Your profile</h1>
            <p role="alert">
              We could not load your profile right now.{" "}
              <a href="/profile" className="text-blue-800 underline">
                Try again
              </a>
            </p>
          </>
        ) : (
          <>
            <header className="flex items-center gap-4">
              <Avatar size={56} src={ownPhoto} />
              <div>
                <h1 className="text-3xl font-semibold">Your profile</h1>
                <p className="text-slate-700">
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
              className="space-y-4 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="photo-heading" className="text-lg font-semibold">
                Profile photo
              </h2>
              {notice && (
                <p
                  role={notice.error ? "alert" : "status"}
                  data-testid="photo-notice"
                  className={notice.error ? "text-red-800" : "text-green-800"}
                >
                  {notice.text}
                </p>
              )}
              <div className="flex items-center gap-4">
                <Avatar size={80} src={ownPhoto} />
                <p className="text-slate-700">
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
                <button
                  type="submit"
                  className="rounded-md bg-blue-800 px-4 py-2 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {ownPhoto ? "Replace photo" : "Save photo"}
                </button>
              </form>
              {ownPhoto && (
                <form action={removePhotoAction}>
                  <button
                    type="submit"
                    className="rounded-md border border-slate-500 bg-white px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    Remove photo
                  </button>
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
                <Link
                  href="/settings/privacy#photo"
                  className="text-blue-800 underline"
                >
                  Change who sees your photo
                </Link>
              </p>
            </section>
            <p>
              <Link
                href="/settings/privacy"
                className="text-blue-800 underline"
              >
                Privacy settings: choose what friends see of your timetable
              </Link>
            </p>
            <section
              aria-labelledby="password-heading"
              className="space-y-3 rounded-lg border border-slate-300 bg-white p-5"
            >
              <h2 id="password-heading" className="text-lg font-semibold">
                Set or change password
              </h2>
              <p className="text-slate-700">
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
          </>
        )}
      </div>
    </main>
  );
}
