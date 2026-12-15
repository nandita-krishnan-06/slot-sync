/**
 * Magnetic Field colour (Task 034g, plan D7). Ported from
 * experiment/magnetic-field at 722c201 (field/materials.ts), keeping only
 * the owner-approved material: Translucent Overlap with translucent layers
 * at 85% opacity. Monochrome and Chromatic Seams stay in the lab.
 *
 * Each person keeps one hue from the Common Ground palette by id, so a
 * person's colour doesn't change when others are picked or unpicked.
 * The field is decorative: colour here never carries information.
 */

export type Theme = "light" | "dark";

/** Layer opacity of each person's wash (approved: 85%). */
export const LAYER_OPACITY = 0.85;
/** Opacity of the bridge underpaint for translucent layers. */
export const SUBSTRATE_OPACITY = 0.4;

const palettes = {
  light: {
    colors: ["#EBAA96", "#9EB9DF", "#B6BDAA", "#C2AEC8", "#D8C2A5"],
    bridge: "#A99ABB",
  },
  dark: {
    colors: ["#DFA28F", "#9CADD9", "#A2AE99", "#B6A0BE", "#BFA78C"],
    bridge: "#7886AF",
  },
} as const;

export function lobeColor(id: number, theme: Theme): string {
  const colors = palettes[theme].colors;
  return colors[(id - 1) % colors.length];
}

export function substrateColor(theme: Theme): string {
  return palettes[theme].bridge;
}
