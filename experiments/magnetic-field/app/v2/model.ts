import { scenarios, viewer, type Scenario } from "../home/fixtures";
export type Entry = {
  id: number;
  weekday: number;
  start: number;
  end: number;
  title: string;
  room: string;
};
export type Book = { entries: Entry[]; confirmed: boolean; original: boolean };
export function bookFor(key: Scenario): Book {
  const f = scenarios[key];
  return {
    entries: f.classes
      .map<Entry>((c, i) => ({
        id: i + 1,
        weekday: 0,
        start: c.span[0],
        end: c.span[1],
        title: c.title,
        room: c.room,
      }))
      .concat(
        f.classes.length
          ? [
              {
                id: 10,
                weekday: 1,
                start: 570,
                end: 690,
                title: "Visual Systems",
                room: "Studio 1",
              },
              {
                id: 11,
                weekday: 1,
                start: 810,
                end: 900,
                title: "Algorithms",
                room: "B-204",
              },
              {
                id: 12,
                weekday: 2,
                start: 630,
                end: 735,
                title: "Interaction Design",
                room: "Studio 2",
              },
              {
                id: 13,
                weekday: 3,
                start: 720,
                end: 840,
                title: "Networks Lab",
                room: "B-108",
              },
              {
                id: 14,
                weekday: 4,
                start: 570,
                end: 660,
                title: "Applied Mathematics",
                room: "C-102",
              },
            ]
          : [],
      ),
    confirmed: !!f.coverage,
    original: true,
  };
}
export function validateEntry(item: Entry, entries: Entry[]) {
  if (!item.title.trim() || !item.room.trim())
    return "Enter a subject and classroom.";
  if (
    !Number.isInteger(item.start) ||
    !Number.isInteger(item.end) ||
    item.start < 0 ||
    item.end > 1440 ||
    item.start >= item.end
  )
    return "End time must be later than start time.";
  if (
    entries.some(
      (e) =>
        e.id !== item.id &&
        e.weekday === item.weekday &&
        e.start < item.end &&
        item.start < e.end,
    )
  )
    return "These times overlap another class. Revise the interval.";
  return "";
}
export type Query = {
  period: string;
  start: string;
  end: string;
  minimum: number;
  window: string;
};
export const initialQuery: Query = {
  period: "Day",
  start: "2026-12-07",
  end: "2026-12-07",
  minimum: 30,
  window: "Any time",
};
export function resultFor(
  ids: number[],
  eligible: number[],
  scenario: Scenario,
  book: Book,
  q: Query,
  now: number,
) {
  if (!ids.length) return { message: "Choose at least one participant." };
  if (ids.some((id) => id !== viewer && !eligible.includes(id)))
    return {
      message:
        "Access lost. Remove the unavailable participant to revise this search.",
    };
  if (q.start > q.end || !q.start || !q.end)
    return { message: "Choose a valid date range." };
  if (scenario === "stale")
    return {
      message: "Unavailable · refresh the timetable data and try again.",
    };
  if (
    (ids.includes(viewer) && (!book.original || !book.confirmed)) ||
    scenario === "mixed" ||
    ids.includes(5)
  )
    return {
      message: "Unknown · confirmed coverage is missing for this request.",
    };
  const supported =
    scenario === "complete" &&
    now === 745 &&
    q.period === "Day" &&
    q.start === initialQuery.start &&
    q.end === initialQuery.end &&
    q.window === "Any time";
  if (supported) {
    const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
    const windows: Record<string, readonly [number, number]> = {
      "20": [745, 840],
      "1,20": [745, 810],
      "1,2": [745, 810],
      "2,4,20": [745, 790],
      "1": [745, 810],
      "2": [745, 840],
      "2,4": [745, 790],
      "1,2,20": [745, 810],
      "2,20": [745, 840],
      "1,2,4,20": [745, 790],
      "1,4,20": [745, 790],
      "4,20": [745, 790],
    };
    const span = windows[key];
    if (span)
      return span[1] - span[0] >= q.minimum
        ? { message: "Confirmed common window", span }
        : {
            message:
              "No match · the confirmed window is shorter than the requested duration.",
          };
  }
  return {
    message:
      "No prepared result for this request. The sample uses Monday 7 December, Day, Any time, with the default requester selection.",
  };
}
