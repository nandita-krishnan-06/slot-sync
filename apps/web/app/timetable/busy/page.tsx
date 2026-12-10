import Link from "next/link";
import {
  CARD,
  DANGER,
  first,
  FOCUS,
  LINK,
  PRIMARY,
  SECONDARY,
} from "@/app/people/ui";
import { publicEnv } from "@/lib/env";
import {
  BLOCK_MAX_DAYS,
  describeBlock,
  LABEL_MAX,
  listBusyBlocks,
  splitBlocks,
  todayIn,
  type BusyBlock,
} from "@/lib/schedule-changes";
import { requireProfile } from "@/lib/session";
import { DEFAULT_TIMEZONE, getMyTimetable } from "@/lib/timetable";
import {
  addBusyBlockAction,
  deleteBusyBlockAction,
  replaceBusyBlockAction,
} from "../changes-actions";
import { TimetableNotice } from "../ui";

export const metadata = { title: "Private commitments · SlotSync" };
// Signed-in pages are rendered per request and never cached or shared.
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const INPUT = `rounded border border-slate-500 px-2 py-1 ${FOCUS}`;
const PATH = "/timetable/busy";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-slate-50 px-5 py-12 text-slate-950 sm:py-20">
      <div className="mx-auto max-w-3xl space-y-6">
        <p className="flex flex-wrap gap-4">
          <Link href="/home" className={LINK}>
            Back to Home
          </Link>
          <Link href="/timetable" className={LINK}>
            Timetable
          </Link>
        </p>
        <h1 className="text-3xl font-semibold">Private commitments</h1>
        {children}
      </div>
    </main>
  );
}

function BlockFields({ block, today }: { block?: BusyBlock; today: string }) {
  return (
    <div className="flex flex-wrap gap-4">
      <label className="flex flex-col">
        <span className="font-medium">Starts on</span>
        <input
          type="date"
          name="start_date"
          required
          defaultValue={block?.start_date ?? today}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Start time</span>
        <input
          type="time"
          name="start"
          required
          step={60}
          defaultValue={block?.start}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Ends on (if another day)</span>
        <input
          type="date"
          name="end_date"
          defaultValue={
            block && block.end_date !== block.start_date
              ? block.end_date
              : undefined
          }
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">End time</span>
        <input
          type="time"
          name="end"
          required
          step={60}
          defaultValue={block?.end}
          className={INPUT}
        />
      </label>
      <label className="flex flex-col">
        <span className="font-medium">Label (optional, only you see it)</span>
        <input
          type="text"
          name="label"
          maxLength={LABEL_MAX}
          defaultValue={block?.label ?? ""}
          className={INPUT}
        />
      </label>
    </div>
  );
}

function BlockList({
  blocks,
  editing,
  confirming,
  today,
  testId,
}: {
  blocks: BusyBlock[];
  editing: string | undefined;
  confirming: string | undefined;
  today: string;
  testId: string;
}) {
  return (
    <ul className="space-y-3" data-testid={testId}>
      {blocks.map((block) => (
        <li key={block.id} className="space-y-2 border-t border-slate-200 pt-3">
          <p>
            <span className="font-medium">{describeBlock(block)}</span>{" "}
            <span className="text-slate-700">({block.timezone})</span>
            {block.label && <span className="block">{block.label}</span>}
          </p>
          {editing === block.id ? (
            <form action={replaceBusyBlockAction} className="space-y-3">
              <input type="hidden" name="block" value={block.id} />
              <input type="hidden" name="timezone" value={block.timezone} />
              <BlockFields block={block} today={today} />
              <div className="flex gap-3">
                <button type="submit" className={PRIMARY}>
                  Save commitment
                </button>
                <Link href={PATH} className={LINK}>
                  Cancel
                </Link>
              </div>
            </form>
          ) : confirming === block.id ? (
            <form action={deleteBusyBlockAction} className="space-y-2">
              <input type="hidden" name="block" value={block.id} />
              <p>Delete this commitment?</p>
              <div className="flex gap-3">
                <button type="submit" className={DANGER}>
                  Yes, delete
                </button>
                <Link href={PATH} className={LINK}>
                  Cancel
                </Link>
              </div>
            </form>
          ) : (
            <p className="flex gap-4">
              <Link
                href={`${PATH}?edit=${block.id}`}
                className={LINK}
                aria-label={`Edit ${describeBlock(block)}`}
              >
                Edit
              </Link>
              <Link
                href={`${PATH}?delete=${block.id}`}
                className={LINK}
                aria-label={`Delete ${describeBlock(block)}`}
              >
                Delete
              </Link>
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function BusyBlocksPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const gate = await requireProfile(PATH);
  const params = await searchParams;

  if (gate.state === "unavailable") {
    return (
      <Shell>
        <p role="alert">
          We could not load your account right now.{" "}
          <Link href={PATH} className={LINK}>
            Try again
          </Link>
        </p>
      </Shell>
    );
  }

  const api = publicEnv().apiBaseUrl;
  const [blocks, mine] = await Promise.all([
    listBusyBlocks(api, gate.accessToken),
    getMyTimetable(api, gate.accessToken),
  ]);
  const zone =
    (mine.ok ? mine.value.semester?.timezone : undefined) ?? DEFAULT_TIMEZONE;
  const today = todayIn(zone);
  const editing = first(params.edit);
  const confirming = first(params.delete);

  return (
    <Shell>
      <TimetableNotice code={first(params.notice)} />
      <p className="text-slate-700">
        Add things that make you busy outside your timetable, such as a club
        meeting or an appointment. Only you see these details. When others check
        when you&apos;re free, they only ever see that you&apos;re busy, never
        what or why.
      </p>

      <section aria-labelledby="add-heading" className={CARD}>
        <h2 id="add-heading" className="text-lg font-semibold">
          Add a commitment
        </h2>
        <p className="text-sm text-slate-700">
          Times are in {zone}. A commitment can run overnight or over several
          days, up to {BLOCK_MAX_DAYS}.
        </p>
        <form action={addBusyBlockAction} className="space-y-3">
          <BlockFields today={today} />
          <button type="submit" className={SECONDARY}>
            Add commitment
          </button>
        </form>
      </section>

      {!blocks.ok ? (
        <p role="alert">
          We couldn&apos;t load your commitments.{" "}
          <Link href={PATH} className={LINK}>
            Try again
          </Link>
        </p>
      ) : (
        (() => {
          const { upcoming, past } = splitBlocks(blocks.value, new Date());
          return (
            <>
              <section aria-labelledby="upcoming-heading" className={CARD}>
                <h2 id="upcoming-heading" className="text-lg font-semibold">
                  Upcoming
                </h2>
                {upcoming.length === 0 ? (
                  <p className="text-slate-700">No upcoming commitments.</p>
                ) : (
                  <BlockList
                    blocks={upcoming}
                    editing={editing}
                    confirming={confirming}
                    today={today}
                    testId="upcoming-blocks"
                  />
                )}
              </section>
              {past.length > 0 && (
                <section aria-labelledby="past-heading" className={CARD}>
                  <h2 id="past-heading" className="text-lg font-semibold">
                    Past
                  </h2>
                  <BlockList
                    blocks={past}
                    editing={editing}
                    confirming={confirming}
                    today={today}
                    testId="past-blocks"
                  />
                </section>
              )}
            </>
          );
        })()
      )}
    </Shell>
  );
}
