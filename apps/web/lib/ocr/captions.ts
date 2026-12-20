/**
 * What the import panel says while an image is read (Task 038c, Nandita's
 * 2026-12-17 request: make the wait fun). Each step has a plain name, which
 * is what screen readers hear, and a few captions in SlotSync's voice
 * (PRODUCT.md: plain first, dry wit, no emoji, never instead of the facts),
 * which rotate on screen while the step runs.
 */
export type ReadingStep = "starting" | "downloading" | "reading" | "sorting";

export const STEP_NAMES: Record<ReadingStep, string> = {
  starting: "Starting the reader",
  downloading: "Downloading the reader (first time only)",
  reading: "Reading your image on this device",
  sorting: "Working out your timetable",
};

export const CAPTIONS: Record<ReadingStep, readonly string[]> = {
  starting: [
    "Waking the reader up. It isn't a morning person either.",
    "Finding its glasses.",
  ],
  downloading: [
    "Fetching the reader. Only this once, promise.",
    "Unpacking a small library of letters.",
    "Teaching it what a Tuesday looks like.",
    "Nearly there. Good time to stretch.",
  ],
  reading: [
    "Squinting at your timetable.",
    "Reading every cell, even the tiny ones.",
    "Telling 8:00 from 9:00, carefully.",
    "Decoding room numbers. Someone chose these on purpose.",
    "Still reading. Your timetable has a lot to say.",
  ],
  sorting: [
    "Lining classes up by day.",
    "Fitting each class into its slot.",
    "Checking nothing overlaps by accident.",
  ],
};

/** How long each caption stays up. */
export const CAPTION_MS = 3500;

/** The caption to show `elapsed` ms into a step; stays put without motion. */
export function captionFor(
  step: ReadingStep,
  elapsed: number,
  moving: boolean,
): string {
  const list = CAPTIONS[step];
  if (!moving) return list[0];
  return list[Math.floor(elapsed / CAPTION_MS) % list.length];
}
