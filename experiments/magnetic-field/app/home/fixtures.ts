import { participants } from "../../field/fixtures";

export type Span = readonly [start: number, end: number];
type Class = { span: Span; title: string; room: string };
type FreeWindow = { span: Span; boundary: "busy" | "coverage" };
type Friend = {
  id: number;
  windows: readonly FreeWindow[];
  busy?: Span;
};
type Fixture = {
  label: string;
  now: number;
  coverage: Span | null;
  classes: readonly Class[];
  free: readonly FreeWindow[];
  friends: readonly Friend[];
  refresh: "current" | "stale" | "revoked";
  revoked?: number;
  observed?: number;
};

export const dateLabel = "Monday, 7 December";
export const year = 2026;
export const timezone = "Asia/Kolkata";
export const day: Span = [540, 1020];
export const viewer = 20;
export const groups = [
  {
    title: "Design Studio",
    initials: "DS",
    detail: "Studio project",
    members: [1, 4, 5],
  },
  {
    title: "Study Circle",
    initials: "SC",
    detail: "Algorithms",
    members: [2, 4],
  },
] as const;

const foundation = {
  now: 745,
  coverage: [540, 1020],
  classes: [
    { span: [550, 620], title: "Data Structures", room: "B-204" },
    { span: [660, 735], title: "Interaction Design", room: "Studio 2" },
    { span: [840, 915], title: "Computer Networks", room: "B-108" },
    { span: [960, 1020], title: "Applied Mathematics", room: "C-102" },
  ],
  free: [
    { span: [540, 550], boundary: "busy" },
    { span: [620, 660], boundary: "busy" },
    { span: [735, 840], boundary: "busy" },
    { span: [915, 960], boundary: "busy" },
  ],
  friends: [
    {
      id: 1,
      windows: [{ span: [725, 810], boundary: "busy" }],
      busy: [810, 870],
    },
    {
      id: 2,
      windows: [{ span: [705, 840], boundary: "busy" }],
      busy: [840, 900],
    },
    { id: 4, windows: [{ span: [740, 790], boundary: "coverage" }] },
  ],
  refresh: "current",
} as const satisfies Omit<Fixture, "label">;

export const scenarios = {
  complete: { ...foundation, label: "Confirmed schedule · free now" },
  inClass: { ...foundation, label: "In class · free later", now: 702 },
  unconfirmed: {
    ...foundation,
    label: "Timetable needs confirmation",
    coverage: null,
    free: [],
  },
  confirmedEmpty: {
    ...foundation,
    label: "Confirmed empty timetable",
    coverage: [600, 945],
    classes: [],
    free: [{ span: [600, 945], boundary: "coverage" }],
  },
  noFriends: { ...foundation, label: "No mutual friends", friends: [] },
  noFreeFriends: {
    ...foundation,
    label: "No friends confirmed free",
    friends: [
      { id: 1, windows: [], busy: [730, 810] },
      { id: 2, windows: [] },
    ],
  },
  mixed: {
    ...foundation,
    label: "Mixed availability",
    friends: [
      foundation.friends[0],
      { id: 2, windows: [] },
      { id: 4, windows: [], busy: [730, 795] },
    ],
  },
  stale: {
    ...foundation,
    label: "Refresh failed · stale snapshot",
    refresh: "stale",
    observed: 740,
  },
  coverageEnding: {
    ...foundation,
    label: "Coverage ends soon",
    now: 780,
    coverage: [540, 788],
    classes: foundation.classes.slice(0, 2),
    free: [{ span: [735, 788], boundary: "coverage" }],
    friends: [foundation.friends[2]],
  },
  revoked: {
    ...foundation,
    label: "Access revoked",
    refresh: "revoked",
    revoked: 1,
    friends: [foundation.friends[1], foundation.friends[2]],
  },
} as const satisfies Record<string, Fixture>;

export type Scenario = keyof typeof scenarios;
export const scenarioKeys = Object.keys(scenarios) as Scenario[];

export function contains([start, end]: Span, minute: number) {
  return minute >= start && minute < end;
}

export function timeText(minute: number) {
  return [Math.floor(minute / 60), minute % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function durationText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? hours + "h" : "", remainder || !hours ? remainder + "m" : ""]
    .filter(Boolean)
    .join(" ");
}

export function position(minute: number, domain: Span) {
  return ((minute - domain[0]) / (domain[1] - domain[0])) * 100;
}

export function bounds([start, end]: Span, domain: Span): Span | null {
  const left = Math.max(start, domain[0]);
  const right = Math.min(end, domain[1]);
  return right > left
    ? [position(left, domain), position(right, domain)]
    : null;
}

export function nameOf(id: number) {
  return id === viewer
    ? "You"
    : (participants.find((person) => person.id === id)?.name ?? "Participant");
}

export function readFixture(key: Scenario, minute: number, refreshed = false) {
  const fixture: Fixture = scenarios[key];
  const stale = fixture.refresh === "stale" && !refreshed;
  return {
    ...fixture,
    stale,
    eligibleIds: [
      ...new Set([
        ...fixture.friends.map(({ id }) => id),
        ...groups.flatMap(({ members }) => [...members]),
      ]),
    ].filter((id) => id !== fixture.revoked),
    currentClass: fixture.classes.find(({ span }) => contains(span, minute)),
    currentFree: fixture.free.find(({ span }) => contains(span, minute)),
    laterFree: fixture.free.find(({ span }) => span[0] > minute),
    friends: fixture.friends.map((friend) => {
      const window = friend.windows.find(({ span }) => contains(span, minute));
      if (window)
        return {
          id: friend.id,
          state: stale ? ("stale" as const) : ("free" as const),
          window,
        };
      return {
        id: friend.id,
        state: stale
          ? ("unavailable" as const)
          : friend.busy && contains(friend.busy, minute)
            ? ("busy" as const)
            : ("unknown" as const),
        window: undefined,
      };
    }),
  };
}

export type Snapshot = ReturnType<typeof readFixture>;
