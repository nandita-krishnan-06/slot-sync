/**
 * Suggestions for degree and department (Task 036b, 2026-12-18). The
 * fields stay free text (1 to 80 characters, decision D3): the list only
 * helps people type less, and anything not listed can still be typed.
 */
export const DEGREES = [
  "B.Tech",
  "B.E.",
  "B.Sc",
  "B.Com",
  "B.A.",
  "BBA",
  "BCA",
  "B.Arch",
  "B.Des",
  "B.Pharm",
  "MBBS",
  "BDS",
  "LLB",
  "BA LLB",
  "BBA LLB",
  "Integrated M.Tech",
  "Integrated M.Sc",
  "M.Tech",
  "M.E.",
  "M.Sc",
  "M.Com",
  "M.A.",
  "MBA",
  "MCA",
  "M.Des",
  "LLM",
  "PhD",
  "Diploma",
] as const;

export const DEPARTMENTS = [
  "Aerospace Engineering",
  "Architecture",
  "Artificial Intelligence and Data Science",
  "Biology",
  "Biotechnology",
  "Chemical Engineering",
  "Chemistry",
  "Civil Engineering",
  "Commerce",
  "Computer Science and Engineering",
  "Design",
  "Economics",
  "Electrical and Electronics Engineering",
  "Electrical Engineering",
  "Electronics and Communication Engineering",
  "English",
  "Fine Arts",
  "History",
  "Information Technology",
  "Law",
  "Management",
  "Mass Communication",
  "Mathematics",
  "Mechanical Engineering",
  "Medicine",
  "Pharmacy",
  "Physics",
  "Political Science",
  "Psychology",
  "Sociology",
] as const;

const SKIP = new Set(["and", "of", "the", "&"]);
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

type Entry = {
  label: string;
  compact: string;
  words: string[];
  initials: string;
};

function entry(label: string): Entry {
  const w = words(label);
  return {
    label,
    compact: compact(label),
    words: w,
    initials: w
      .filter((x) => !SKIP.has(x))
      .map((x) => x[0])
      .join(""),
  };
}

const cache = new Map<readonly string[], Entry[]>();

/**
 * Options matching what was typed, best first: "btech" finds "B.Tech" and
 * "cse" finds "Computer Science and Engineering". Empty shows all.
 */
export function suggest(options: readonly string[], query: string): string[] {
  let entries = cache.get(options);
  if (!entries) {
    entries = options.map(entry);
    cache.set(options, entries);
  }
  const q = compact(query);
  if (!q) return [...options];
  const tokens = words(query);
  const ranked: [number, string][] = [];
  for (const e of entries) {
    let rank = -1;
    if (e.compact === q || e.initials === q) rank = 0;
    else if (e.compact.startsWith(q)) rank = 1;
    else if (e.initials.startsWith(q)) rank = 2;
    else if (tokens.every((t) => e.words.some((w) => w.startsWith(t))))
      rank = 3;
    else if (e.compact.includes(q)) rank = 4;
    if (rank >= 0) ranked.push([rank, e.label]);
  }
  return ranked.sort((a, b) => a[0] - b[0]).map(([, label]) => label);
}
