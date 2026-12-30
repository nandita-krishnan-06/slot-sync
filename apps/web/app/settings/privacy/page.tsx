import Link from "next/link";
import { SettingsHead } from "../head";
import { first } from "@/app/people/ui";
import { Choices, type ChoiceOption } from "../choices";
import { publicEnv } from "@/lib/env";
import { AUDIENCE_HINT, AUDIENCE_LABEL } from "@/lib/photos";
import { explain, getPrivacy, PHOTO_AUDIENCES } from "@/lib/privacy";
import { requireProfile } from "@/lib/session";
import {
  saveDefaultAction,
  saveGroupVisibilityAction,
  saveOverrideAction,
  savePhotoVisibilityAction,
} from "./actions";
import { Callout } from "@/components/ui";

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

const LEVEL_SHORT = { full: "full", availability: "free or busy" } as const;

/** The three choices for a group or a person: inherit, full, or free/busy. */
function levelOptions(inherit: string, unrelated = false): ChoiceOption[] {
  return [
    { value: "default", title: inherit },
    { value: "full", title: "Full timetable", disabled: unrelated },
    { value: "availability", title: "Free or busy", disabled: unrelated },
  ];
}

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
    <main className="st">
      <SettingsHead title="Privacy" />
      {notice && (
        <Callout tone={notice.error ? "error" : "success"} testId="notice">
          {notice.text}
        </Callout>
      )}
      <p className="st-lead">
        Only your friends and people in your groups can see your timetable,
        never strangers. Choose how much they see. Personal busy blocks are
        always private: others only see that you are busy. Blocked people see
        nothing.
      </p>

      {!privacy || !privacy.ok ? (
        <p role="alert" className="st-error">
          We could not load your privacy settings.{" "}
          <Link href="/settings/privacy" className="pp-link">
            Try again
          </Link>
        </p>
      ) : (
        <>
          <section aria-labelledby="default-heading" className="st-section">
            <h2 id="default-heading" className="st-section-title">
              Your default
            </h2>
            <p className="st-quiet">
              What friends and groups see unless you choose otherwise.
            </p>
            <Choices
              action={saveDefaultAction}
              label="Your default"
              field="default_visibility"
              current={privacy.value.default_visibility}
              cards
              options={[
                {
                  value: "full",
                  title: "Full timetable",
                  detail:
                    "When you are free or busy, plus subjects and classrooms. This is the starting setting.",
                },
                {
                  value: "availability",
                  title: "Availability only",
                  detail:
                    "Only when you are free or busy. No subjects or classrooms.",
                },
              ]}
            />
          </section>

          <section
            id="photo"
            aria-labelledby="photo-heading"
            className="st-section"
          >
            <h2 id="photo-heading" className="st-section-title">
              Profile photo
            </h2>
            <p className="st-quiet">Who sees your profile photo.</p>
            <Choices
              action={savePhotoVisibilityAction}
              label="Who sees your profile photo"
              field="photo_visibility"
              current={privacy.value.photo_visibility}
              cards
              options={PHOTO_AUDIENCES.map((audience) => ({
                value: audience,
                title: AUDIENCE_LABEL[audience],
                detail:
                  AUDIENCE_HINT[audience] +
                  (audience === "friends"
                    ? " This is the starting setting."
                    : ""),
              }))}
            />
            <p className="st-quiet">
              People you block, or who block you, never see it. Everyone who
              can&apos;t see it sees the default picture, so they can&apos;t
              tell you have one.
            </p>
          </section>

          <section aria-labelledby="groups-heading" className="st-section">
            <h2 id="groups-heading" className="st-section-title">
              Groups
            </h2>
            <p className="st-quiet">
              Someone in several of your groups sees the most private of those
              settings, unless you choose a setting just for them below.
            </p>
            {privacy.value.groups.length === 0 ? (
              <p className="st-quiet">You&apos;re not in any groups.</p>
            ) : (
              <ul className="st-rows" data-testid="privacy-groups">
                {privacy.value.groups.map((group) => (
                  <li key={group.id} id={`g-${group.id}`} className="st-who">
                    <strong className="st-who-name">{group.name}</strong>
                    <Choices
                      action={saveGroupVisibilityAction}
                      label={`What ${group.name} sees`}
                      field="choice"
                      current={group.visibility ?? "default"}
                      hidden={{ group: group.id }}
                      options={levelOptions(
                        `Default (${LEVEL_SHORT[privacy.value.default_visibility]})`,
                      )}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="people-heading" className="st-section">
            <h2 id="people-heading" className="st-section-title">
              People
            </h2>
            {privacy.value.people.length === 0 ? (
              <p className="st-quiet">
                No friends or group members yet. Everyone you add will see your
                default.
              </p>
            ) : (
              <ul className="st-rows" data-testid="privacy-people">
                {privacy.value.people.map((person) => {
                  const related = person.friend || person.shared_groups > 0;
                  return (
                    <li
                      key={person.username}
                      id={`u-${person.username}`}
                      className="st-who"
                    >
                      <span className="st-who-name">
                        <Link
                          href={`/people/${person.username}`}
                          className="st-person"
                        >
                          {person.display_name}
                        </Link>{" "}
                        <span className="st-quiet">@{person.username}</span>
                      </span>
                      <p
                        className="st-explain"
                        data-testid={`explain-${person.username}`}
                      >
                        {explain(person)}
                      </p>
                      <Choices
                        action={saveOverrideAction}
                        label={`What ${person.display_name} sees`}
                        field="choice"
                        current={person.override ?? "default"}
                        hidden={{ username: person.username }}
                        options={levelOptions(
                          person.shared_groups > 0
                            ? "Group settings"
                            : `Default (${LEVEL_SHORT[privacy.value.default_visibility]})`,
                          !related,
                        )}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
