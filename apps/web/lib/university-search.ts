import type { University } from "@/lib/api";

/**
 * Instant university search in the browser (Task 036a). The whole list
 * (about 200 rows) loads once, and every keystroke filters it locally, so
 * results change within milliseconds instead of waiting on the API.
 *
 * A query matches when each of its words starts a word of the name, city,
 * state or a short name, or starts the name's initials. So "vit" finds
 * Vellore Institute of Technology and its campuses, "bits goa" finds the
 * Goa campus, and "iit bom" finds IIT Bombay.
 */

const SMALL = new Set(["of", "and", "the", "for", "&"]);

function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function words(text: string): string[] {
  const folded = fold(text);
  return folded ? folded.split(" ") : [];
}

/** "Vellore Institute of Technology, Chennai" -> "vit" (part before a comma). */
export function initials(name: string): string {
  const main = name.split(",")[0].replace(/\([^)]*\)/g, " ");
  return words(main)
    .filter((w) => !SMALL.has(w))
    .map((w) => w[0])
    .join("");
}

export type Indexed = {
  university: University;
  words: string[];
  initials: string;
  aliases: string[];
  name: string;
};

export function index(universities: University[]): Indexed[] {
  return universities
    .map((university) => {
      const aliases = (university.aliases ?? []).map(fold);
      return {
        university,
        name: fold(university.name),
        initials: initials(university.name),
        aliases,
        words: [
          ...words(university.name),
          ...words(university.city ?? ""),
          ...words(university.state ?? ""),
          ...aliases.flatMap((a) => a.split(" ")),
        ],
      };
    })
    .sort((a, b) => a.university.name.localeCompare(b.university.name));
}

function rank(entry: Indexed, q: string, tokens: string[]): number | null {
  const matches = tokens.every(
    (t) =>
      entry.initials.startsWith(t) || entry.words.some((w) => w.startsWith(t)),
  );
  if (!matches) return null;
  if (entry.initials === q.replace(/ /g, "") || entry.aliases.includes(q))
    return 0;
  if (entry.aliases.some((a) => a.startsWith(q))) return 1;
  if (entry.name.startsWith(q)) return 2;
  if (entry.initials.startsWith(tokens[0])) return 3;
  return 4;
}

/** Matching universities, best first; the whole list (A to Z) for an empty query. */
export function search(entries: Indexed[], query: string): University[] {
  const q = fold(query);
  if (!q) return entries.map((e) => e.university);
  const tokens = q.split(" ");
  const ranked: [number, number, University][] = [];
  entries.forEach((entry, i) => {
    const r = rank(entry, q, tokens);
    if (r !== null) ranked.push([r, i, entry.university]);
  });
  return ranked.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
