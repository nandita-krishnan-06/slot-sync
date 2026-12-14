import Link from "next/link";
import { CARD, LINK, PRIMARY, first } from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import { AUDIENCE_HINT, AUDIENCE_LABEL } from "@/lib/photos";
import {
  explain,
  getPrivacy,
  LEVEL_LABEL,
  PHOTO_AUDIENCES,
} from "@/lib/privacy";
import { requireProfile } from "@/lib/session";
import {
  saveDefaultAction,
  saveGroupVisibilityAction,
  saveOverrideAction,
  savePhotoVisibilityAction,
} from "./actions";
import { CHECK, Callout, HEADING, INPUT_INLINE, TITLE } from "@/components/ui";

export const metadata = { title: "Privacy · SlotSync" };
export const dynamic = "force-dynamic";

const NOTICES: Record<string, { error: boolean; text: string }> = {
  default_saved: { error: false, text: "Your default has been saved." },
  person_saved: { error: false, text: "Saved." },
  group_saved: { error: false, text: "Group setting saved." },
  photo_saved: { error: false, text: "Photo setting saved." },
  no_relationship: {
    error: true,
    text: "You can only choose a setting for friends and people in your groups.",
  },
  group_not_found: {
    error: true,
    text: "That group doesn't exist, or you're not a member any more.",
  },
  unavailable: {
    error: true,
    text: "We couldn't save that right now. Please try again.",
  },
};

const SELECT = INPUT_INLINE;

export default async function PrivacyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireProfile("/settings/privacy");
  const code = first((await searchParams).notice);
  const notice = code && Object.hasOwn(NOTICES, code) ? NOTICES[code] : null;
  const privacy =
    gate.state === "ready"
      ? await getPrivacy(publicEnv().apiBaseUrl, gate.accessToken)
      : null;

  return (
    <main className="px-5 py-10 sm:py-14">
      <div className="mx-auto max-w-lg space-y-6">
        <p>
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
        </p>
        <h1 className={TITLE}>Privacy</h1>
        {notice && (
          <Callout tone={notice.error ? "error" : "success"} testId="notice">
            {notice.text}
          </Callout>
        )}
        <p>
          Only your friends and people in your groups can see your timetable,
          never strangers. Choose how much they see. Personal busy blocks are
          always private: others only see that you are busy. Blocked people see
          nothing.
        </p>

        {!privacy || !privacy.ok ? (
          <p
            role="alert"
            className="rounded-r-control border-l-4 border-danger bg-danger-surface px-4 py-3"
          >
            We could not load your privacy settings.{" "}
            <Link href="/settings/privacy" className={LINK}>
              Try again
            </Link>
          </p>
        ) : (
          <>
            <section aria-labelledby="default-heading" className={CARD}>
              <h2 id="default-heading" className={HEADING}>
                Your default
              </h2>
              <form action={saveDefaultAction} className="space-y-3">
                <fieldset className="space-y-2">
                  <legend className="mb-1">
                    What friends and groups see unless you choose otherwise
                  </legend>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="default_visibility"
                      value="full"
                      defaultChecked={
                        privacy.value.default_visibility === "full"
                      }
                      className={`mt-1 ${CHECK}`}
                    />
                    <span>
                      <span className="font-medium">Full timetable</span>
                      <span className="block text-ink-quiet">
                        When you are free or busy, plus subjects and classrooms.
                        This is the starting setting.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      name="default_visibility"
                      value="availability"
                      defaultChecked={
                        privacy.value.default_visibility === "availability"
                      }
                      className={`mt-1 ${CHECK}`}
                    />
                    <span>
                      <span className="font-medium">Availability only</span>
                      <span className="block text-ink-quiet">
                        Only when you are free or busy. No subjects or
                        classrooms.
                      </span>
                    </span>
                  </label>
                </fieldset>
                <button type="submit" className={PRIMARY}>
                  Save default
                </button>
              </form>
            </section>

            <section
              id="photo"
              aria-labelledby="photo-heading"
              className={CARD}
            >
              <h2 id="photo-heading" className={HEADING}>
                Profile photo
              </h2>
              <form action={savePhotoVisibilityAction} className="space-y-3">
                <fieldset className="space-y-2">
                  <legend className="mb-1">Who sees your profile photo</legend>
                  {PHOTO_AUDIENCES.map((audience) => (
                    <label key={audience} className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="photo_visibility"
                        value={audience}
                        defaultChecked={
                          privacy.value.photo_visibility === audience
                        }
                        className={`mt-1 ${CHECK}`}
                      />
                      <span>
                        <span className="font-medium">
                          {AUDIENCE_LABEL[audience]}
                        </span>
                        <span className="block text-ink-quiet">
                          {AUDIENCE_HINT[audience]}
                          {audience === "friends"
                            ? " This is the starting setting."
                            : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <p className="text-ink-quiet">
                  People you block, or who block you, never see it. Everyone who
                  can&apos;t see it sees the default picture, so they can&apos;t
                  tell you have one.
                </p>
                <button type="submit" className={PRIMARY}>
                  Save photo setting
                </button>
              </form>
            </section>

            <section aria-labelledby="groups-heading" className={CARD}>
              <h2 id="groups-heading" className={HEADING}>
                Groups
              </h2>
              <p className="text-ink-quiet">
                Someone in several of your groups sees the most private of those
                settings, unless you choose a setting just for them below.
              </p>
              {privacy.value.groups.length === 0 ? (
                <p className="text-ink-quiet">You&apos;re not in any groups.</p>
              ) : (
                <ul className="space-y-4" data-testid="privacy-groups">
                  {privacy.value.groups.map((group) => {
                    const id = `group-${group.id}`;
                    return (
                      <li key={group.id} id={`g-${group.id}`}>
                        <form
                          action={saveGroupVisibilityAction}
                          className="flex flex-wrap items-end gap-2"
                        >
                          <input type="hidden" name="group" value={group.id} />
                          <label htmlFor={id} className="w-full font-medium">
                            What {group.name} sees
                          </label>
                          <select
                            id={id}
                            name="choice"
                            defaultValue={group.visibility ?? "default"}
                            className={SELECT}
                          >
                            <option value="default">
                              Use my default (
                              {LEVEL_LABEL[
                                privacy.value.default_visibility
                              ].toLowerCase()}
                              )
                            </option>
                            <option value="full">{LEVEL_LABEL.full}</option>
                            <option value="availability">
                              {LEVEL_LABEL.availability}
                            </option>
                          </select>
                          <button
                            type="submit"
                            aria-label={`Save setting for ${group.name}`}
                            className={PRIMARY}
                          >
                            Save
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="people-heading" className={CARD}>
              <h2 id="people-heading" className={HEADING}>
                People
              </h2>
              {privacy.value.people.length === 0 ? (
                <p className="text-ink-quiet">
                  No friends or group members yet. Everyone you add will see
                  your default.
                </p>
              ) : (
                <ul className="space-y-4" data-testid="privacy-people">
                  {privacy.value.people.map((person) => {
                    const id = `choice-${person.username}`;
                    const current = person.override ?? "default";
                    const related = person.friend || person.shared_groups > 0;
                    return (
                      <li
                        key={person.username}
                        id={`u-${person.username}`}
                        className="space-y-2"
                      >
                        <p>
                          <Link
                            href={`/people/${person.username}`}
                            className={`font-medium ${LINK}`}
                          >
                            {person.display_name}
                          </Link>{" "}
                          <span className="text-ink-quiet">
                            @{person.username}
                          </span>
                        </p>
                        <p data-testid={`explain-${person.username}`}>
                          {explain(person)}
                        </p>
                        <form
                          action={saveOverrideAction}
                          className="flex flex-wrap items-end gap-2"
                        >
                          <input
                            type="hidden"
                            name="username"
                            value={person.username}
                          />
                          <label htmlFor={id} className="sr-only">
                            What {person.display_name} sees
                          </label>
                          <select
                            id={id}
                            name="choice"
                            defaultValue={current}
                            className={SELECT}
                          >
                            <option value="default">
                              {person.shared_groups > 0
                                ? "No setting just for them (use group settings)"
                                : `Use my default (${LEVEL_LABEL[
                                    privacy.value.default_visibility
                                  ].toLowerCase()})`}
                            </option>
                            <option value="full" disabled={!related}>
                              {LEVEL_LABEL.full}
                            </option>
                            <option value="availability" disabled={!related}>
                              {LEVEL_LABEL.availability}
                            </option>
                          </select>
                          <button
                            type="submit"
                            aria-label={`Save setting for ${person.display_name}`}
                            className={PRIMARY}
                          >
                            Save
                          </button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
