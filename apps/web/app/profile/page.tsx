import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { AccountUnavailable } from "@/components/account-unavailable";
import { Callout } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { PersonPanel } from "@/app/people/panel";
import { first } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import { listGroups } from "@/lib/groups";
import { listFriends } from "@/lib/people";
import {
  AUDIENCE_HINT,
  AUDIENCE_LABEL,
  PHOTO_NOTICES,
  photoUrl,
} from "@/lib/photos";
import { getPrivacy } from "@/lib/privacy";
import { requireProfileAnd } from "@/lib/session";
import { getMyTimetable } from "@/lib/timetable";
import { removePhotoAction } from "./actions";
import { ProfileEditor } from "./editor";
import { PhotoPicker } from "./photo-picker";
import "@/app/people/people.css";
import "./profile.css";

export const metadata = { title: "Your profile · SlotSync" };
export const dynamic = "force-dynamic";

const SHEETS = { edit: "Edit profile", photo: "Profile photo" } as const;
type Sheet = keyof typeof SHEETS;

function Fact({
  href,
  value,
  label,
  hue,
  index,
}: {
  href: string;
  value: string;
  label: string;
  hue: string;
  index: number;
}) {
  return (
    <li>
      <Link
        href={href}
        className="pf-fact"
        data-hue={hue}
        style={{ animationDelay: `${120 + index * 70}ms` }}
      >
        <strong>{value}</strong> <span>{label}</span>
      </Link>
    </li>
  );
}

/**
 * Your profile (Task 037f, milestone 19 approved design): a banner card
 * with your photo, name and studies, and three tiles that open People,
 * Groups and Timetable. Editing and the photo open in a sheet addressed
 * by ?sheet=, so Back closes it. The password moved to Settings, Account.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const env = publicEnv();
  const api = env.apiBaseUrl;
  const { gate, data } = await requireProfileAnd("/profile", (token) =>
    Promise.all([
      getPrivacy(api, token),
      listFriends(api, token),
      listGroups(api, token),
      getMyTimetable(api, token),
    ]),
  );
  if (gate.state === "unavailable") {
    return (
      <main className="pf">
        <h1 className="pp-title">Your profile</h1>
        <AccountUnavailable href="/profile" linkClassName="pp-link" />
      </main>
    );
  }
  const [privacy, friends, groups, timetable] = data ?? [
    null,
    null,
    null,
    null,
  ];
  const params = await searchParams;
  const code = first(params.photo);
  const notice =
    code && Object.hasOwn(PHOTO_NOTICES, code)
      ? PHOTO_NOTICES[code as keyof typeof PHOTO_NOTICES]
      : null;
  const asked = first(params.sheet) ?? (notice ? "photo" : undefined);
  const sheet: Sheet | null =
    asked && Object.hasOwn(SHEETS, asked) ? (asked as Sheet) : null;
  const profile = gate.profile;
  const ownPhoto = photoUrl(profile.photo_url, env.supabaseUrl);
  const audience = privacy?.ok ? privacy.value.photo_visibility : null;
  const studies = [
    profile.degree,
    profile.department,
    profile.graduation_year ? `graduating ${profile.graduation_year}` : null,
  ].filter(Boolean);
  const count = (result: { ok: boolean; value?: unknown[] } | null) =>
    result?.ok && Array.isArray(result.value)
      ? String(result.value.length)
      : "?";
  const classes =
    timetable?.ok && timetable.value.semester
      ? String(timetable.value.classes.length)
      : timetable?.ok
        ? "0"
        : "?";

  return (
    <main className="pf">
      <section className="pf-card" aria-labelledby="profile-name">
        <div className="pf-banner" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="pf-body">
          <span className="pf-avatar">
            <Avatar size={112} src={ownPhoto} />
          </span>
          <h1 id="profile-name" className="pf-name">
            {profile.display_name}
          </h1>
          <p className="pf-line">
            <span data-testid="username">@{profile.username}</span>,{" "}
            {profile.university.name}
          </p>
          {studies.length > 0 && (
            <p className="pf-line pf-quiet">{studies.join(", ")}</p>
          )}
          <div className="pf-actions">
            <Link
              href="/profile?sheet=edit"
              scroll={false}
              className="pp-primary"
            >
              Edit profile
            </Link>
            <Link
              href="/profile?sheet=photo"
              scroll={false}
              className="pp-secondary"
            >
              {ownPhoto ? "Change photo" : "Add a photo"}
            </Link>
          </div>
        </div>
      </section>

      <ul className="pf-facts" aria-label="At a glance">
        <Fact
          href="/people"
          value={count(friends)}
          label={
            friends?.ok && friends.value.length === 1 ? "Friend" : "Friends"
          }
          hue="blue"
          index={0}
        />
        <Fact
          href="/groups"
          value={count(groups)}
          label={groups?.ok && groups.value.length === 1 ? "Group" : "Groups"}
          hue="lavender"
          index={1}
        />
        <Fact
          href="/timetable"
          value={classes}
          label={classes === "1" ? "Class a week" : "Classes a week"}
          hue="coral"
          index={2}
        />
      </ul>

      <p className="pf-more">
        <Link href="/settings" className="pp-secondary">
          Settings
        </Link>
      </p>

      {sheet === "edit" && (
        <PersonPanel
          closeHref="/profile"
          label={SHEETS.edit}
          className="pp-panel pf-panel"
        >
          <div className="pf-sheet">
            <h2 className="pp-modal-title">Edit profile</h2>
            <p className="pf-quiet">
              Your username @{profile.username} is permanent.
            </p>
            <ProfileEditor profile={profile} />
          </div>
        </PersonPanel>
      )}

      {sheet === "photo" && (
        <PersonPanel
          closeHref="/profile"
          label={SHEETS.photo}
          className="pp-panel pf-panel"
        >
          <section
            id="photo"
            className="pf-sheet"
            aria-labelledby="photo-heading"
          >
            <h2 id="photo-heading" className="pp-modal-title">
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
            <div className="pf-photo-now">
              <Avatar size={96} src={ownPhoto} />
              <p className="pf-quiet">
                {ownPhoto
                  ? "This is your photo."
                  : "You have no photo. Everyone sees the default picture."}
              </p>
            </div>
            <form
              action="/profile/photo"
              method="post"
              encType="multipart/form-data"
              className="pf-photo-form"
            >
              <PhotoPicker />
              <SubmitButton className="pp-primary">
                {ownPhoto ? "Replace photo" : "Save photo"}
              </SubmitButton>
            </form>
            {ownPhoto && (
              <form action={removePhotoAction}>
                <SubmitButton className="pp-secondary">
                  Remove photo
                </SubmitButton>
              </form>
            )}
            <p data-testid="photo-audience" className="pf-quiet">
              {audience ? (
                <>
                  Who sees it:{" "}
                  <strong className="pf-ink">{AUDIENCE_LABEL[audience]}</strong>
                  . {AUDIENCE_HINT[audience]}{" "}
                </>
              ) : null}
            </p>
            <Link href="/settings/privacy#photo" className="pp-secondary">
              Change who sees it
            </Link>
          </section>
        </PersonPanel>
      )}
    </main>
  );
}
