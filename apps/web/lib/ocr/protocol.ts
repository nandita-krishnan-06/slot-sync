/**
 * Messages between the import panel and the reader worker (Task 038c),
 * and the pure helpers both sides share.
 */

export type ReaderStep = "starting" | "downloading" | "reading";

export type Word = {
  text: string;
  box: [number, number, number, number];
  score: number;
};

export type ReaderRequest = { type: "read"; image: Blob; threads: number };

export type ReaderMessage =
  | { type: "step"; step: ReaderStep; loaded?: number; total?: number }
  | {
      type: "done";
      words: Word[];
      width: number;
      height: number;
      /** A shrunk grayscale JPEG of the image, for its table lines (D4). */
      image: Blob;
    }
  | { type: "failed"; reason: "unreadable" | "unsupported" | "error" };

/** Largest side of the copy sent to the server. Table lines survive this. */
export const SHRUNK_SIDE = 2400;
/**
 * The API takes up to 4 MB, but the whole request must fit in a 4.5 MB
 * Vercel function body after base64 (lib/extraction.ts MAX_WORDS_BODY_BYTES).
 */
export const MAX_SHRUNK_BYTES = 2_500_000;
/** The API's limits on words (services/api schemas.py). */
export const MAX_WORDS = 3000;
export const MAX_WORD_CHARS = 200;

type Item = { text: string; score: number; poly: ArrayLike<ArrayLike<number>> };

/**
 * Turns the reader's lines (four-corner polygons, possibly tilted) into
 * the upright boxes the API expects, clamped to the image and to the API's
 * limits, dropping empty lines.
 */
export function toWords(items: Item[], width: number, height: number): Word[] {
  const words: Word[] = [];
  for (const item of items) {
    const text = item.text.trim().slice(0, MAX_WORD_CHARS);
    if (!text || item.poly.length === 0) continue;
    const xs = Array.from(item.poly, (p) => p[0]);
    const ys = Array.from(item.poly, (p) => p[1]);
    if (![...xs, ...ys].every(Number.isFinite)) continue;
    const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max);
    words.push({
      text,
      box: [
        clamp(Math.min(...xs), width),
        clamp(Math.min(...ys), height),
        clamp(Math.max(...xs), width),
        clamp(Math.max(...ys), height),
      ],
      score: clamp(Number.isFinite(item.score) ? item.score : 0, 1),
    });
    if (words.length === MAX_WORDS) break;
  }
  return words;
}

/** Size of the shrunk copy: the same shape, longest side at most `side`. */
export function shrunkSize(width: number, height: number, side = SHRUNK_SIDE) {
  const scale = Math.min(1, side / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
