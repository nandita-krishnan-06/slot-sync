import Link from "next/link";
import { WeekBoard } from "@/app/timetable/board";
import { readDay } from "@/app/timetable/ui";
import { firstName, personHue } from "@/lib/find-colors";
import type { PersonCard } from "@/lib/people";
import {
  displayClasses,
  weekdayIn,
  type getPersonTimetable,
} from "@/lib/timetable";
import { blockAction, removeFriendAction } from "./actions";
import { Face } from "./face";
import { ActionButton, DANGER, RelationshipActions, SECONDARY } from "./ui";

type TimetableResult = Awaited<ReturnType<typeof getPersonTimetable>>;

/** `base` with one more query parameter. */
export function withParam(base: string, key: string, value: string): string {
  return `${base}${base.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

/** "@meera · VIT Vellore · B.Tech · 2028", what a friend may see. */
function aboutLine(person: PersonCard): string {
  const d = person.details;
  return [
    `@${person.username}`,
    d?.university,
    d?.degree,
    d?.department,
    d?.graduation_year ? `graduating ${d.graduation_year}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A person's profile (Task 037e): a banner in their colour, their face and
 * name, "Find a time", their week, and what you can do about the
 * friendship. Shown as its own page (/people/[username]) and in the panel
 * that opens from a friend's card on People (`base` is where each of
 * those lives, so links stay there).
 */
export function ProfileBody({
  person,
  photo,
  timetable,
  base,
  from,
  confirm,
  day,
  titleId,
  title: Title,
}: {
  person: PersonCard;
  photo: string | null;
  timetable: TimetableResult | null;
  base: string;
  from: "person" | "panel";
  confirm: string | undefined;
  day: string | undefined;
  titleId?: string;
  title: "h1" | "h2";
}) {
  const name = person.display_name;
  const first = firstName(name);
  const friends = person.relationship === "friends";
  const canBlock =
    person.relationship !== "self" && person.relationship !== "blocked";
  const confirming = confirm === "remove" && friends;
  const confirmingBlock = confirm === "block" && canBlock;

  return (
    <div className="pp-profile" data-hue={personHue(person.username)}>
      <div className="pp-banner" aria-hidden="true" />
      <div className="pp-who">
        <Face
          name={name}
          username={person.username}
          photo={photo}
          size={96}
          className="pp-face-big"
        />
        <div className="min-w-0 flex-1">
          <Title id={titleId} className="pp-name">
            {name}
          </Title>
          <p className="pp-about">{aboutLine(person)}</p>
        </div>
        {person.relationship !== "self" && timetable?.ok && (
          <Link
            href={`/find?with=${encodeURIComponent(person.username)}`}
            className="pp-primary"
          >
            Find a time with {first}
          </Link>
        )}
      </div>

      {person.relationship === "self" ? (
        <section className="pp-card" aria-labelledby="timetable-heading">
          <h3 id="timetable-heading" className="pp-card-title">
            Your week
          </h3>
          <p>
            <Link href="/timetable" className="pp-link">
              View and edit your timetable
            </Link>
          </p>
        </section>
      ) : (
        timetable && (
          <WeekSection
            name={first}
            result={timetable}
            dayHref={(d) => withParam(base, "day", String(d))}
            day={day}
          />
        )
      )}

      <section className="pp-card pp-actions" aria-label="Friendship">
        {!friends && <RelationshipActions person={person} from={from} />}
        {friends && <p className="pp-hint">You are friends.</p>}
        {friends && (
          <div className="pp-row">
            <Link
              href={`/settings/privacy#u-${person.username}`}
              className="pp-secondary"
            >
              What {first} sees of you
            </Link>
            {!confirming && (
              <Link
                href={withParam(base, "confirm", "remove")}
                scroll={false}
                className="pp-quiet"
              >
                Remove friend
              </Link>
            )}
          </div>
        )}
        {confirming && (
          <div
            role="group"
            aria-labelledby="confirm-remove"
            className="pp-confirm"
          >
            <p id="confirm-remove">
              Remove {name} as a friend? They won&apos;t be told, and you can
              send a new request later.
            </p>
            <div className="pp-row">
              <ActionButton
                action={removeFriendAction}
                username={person.username}
                label="Remove friend"
                accessibleName={`Remove friend ${name}`}
                className={DANGER}
                from={from}
              />
              <Link href={base} scroll={false} className={SECONDARY}>
                Keep friend
              </Link>
            </div>
          </div>
        )}
        {canBlock &&
          (confirmingBlock ? (
            <div
              role="group"
              aria-labelledby="confirm-block"
              className="pp-confirm"
            >
              <p id="confirm-block">
                Block {name}? This ends your friendship and any requests between
                you. They won&apos;t be told, and they will no longer be able to
                find you or send you requests.
              </p>
              <div className="pp-row">
                <ActionButton
                  action={blockAction}
                  username={person.username}
                  label="Block"
                  accessibleName={`Block ${name}`}
                  className={DANGER}
                  from={from}
                />
                <Link href={base} scroll={false} className={SECONDARY}>
                  Cancel
                </Link>
              </div>
            </div>
          ) : (
            <p>
              <Link
                href={withParam(base, "confirm", "block")}
                scroll={false}
                className="pp-quiet"
              >
                Block {name}
              </Link>
            </p>
          ))}
      </section>
    </div>
  );
}

function WeekSection({
  name,
  result,
  dayHref,
  day,
}: {
  name: string;
  result: TimetableResult;
  dayHref: (day: number) => string;
  day: string | undefined;
}) {
  const heading = (
    <h3 id="timetable-heading" className="pp-card-title">
      {name}&apos;s week
    </h3>
  );
  if (!result.ok) {
    if (result.reason === "rejected" && result.code === "no_relationship")
      return (
        <section className="pp-card" aria-labelledby="timetable-heading">
          {heading}
          <p className="pp-empty">
            You can see {name}&apos;s week once you are friends or share a
            group.
          </p>
        </section>
      );
    if (result.reason === "rejected") return null;
    return (
      <section className="pp-card" aria-labelledby="timetable-heading">
        {heading}
        <p role="alert">We couldn&apos;t load {name}&apos;s timetable.</p>
      </section>
    );
  }
  const timetable = result.value;
  const semester = timetable.semester;
  const full = timetable.visibility !== "availability";
  return (
    <section
      className="pp-card"
      aria-labelledby="timetable-heading"
      data-testid="person-timetable"
    >
      <div className="pp-row pp-week-head">
        {heading}
        {semester && (
          <span className="pp-hint">
            {full
              ? `${name} shares their full timetable with you`
              : `${name} shares when they have class, not what the classes are`}
          </span>
        )}
      </div>
      {!semester ? (
        <p className="pp-empty">
          {name} hasn&apos;t added a timetable yet, so their free time
          isn&apos;t known.
        </p>
      ) : (
        <>
          <p data-testid="person-readiness" className="pp-ready">
            {semester.ready ? (
              <>
                <strong>Confirmed complete</strong> by {name}.
              </>
            ) : (
              <>
                <strong>Not confirmed yet</strong> by {name}, so their free time
                counts as unknown.
              </>
            )}{" "}
            {"number" in semester && `Semester ${semester.number}. `}
            Times are in {semester.timezone}.
          </p>
          <div className="pp-board">
            <WeekBoard
              classes={displayClasses(timetable)}
              today={weekdayIn(semester.timezone, new Date())}
              day={readDay(day, weekdayIn(semester.timezone, new Date()))}
              readOnly
              dayHref={dayHref}
            />
          </div>
          <p className="pp-hint">
            {full
              ? "Coloured blocks are regular weekly classes. This is not a free-time check."
              : "Striped blocks are busy. You see when, not what."}
          </p>
        </>
      )}
    </section>
  );
}
