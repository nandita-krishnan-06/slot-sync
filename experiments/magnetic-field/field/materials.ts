export const materialNames = {
  monochrome: "Monochrome",
  overlap: "Translucent Overlap",
  seams: "Chromatic Seams",
} as const;

export type Material = keyof typeof materialNames;
export type Theme = "light" | "dark";
export type MaterialSettings = {
  material: Material;
  opacity: number;
  compositing: "translucent" | "controlled";
  curvature: number;
};

export const defaultMaterial: MaterialSettings = {
  material: "overlap",
  opacity: 0.85,
  compositing: "translucent",
  curvature: 0.55,
};

const colorNames = ["Coral", "Periwinkle", "Sage", "Lavender", "Sand"];
const palettes = {
  light: {
    colors: ["#EBAA96", "#9EB9DF", "#B6BDAA", "#C2AEC8", "#D8C2A5"],
    stage: "#F9F6EF",
    bridge: "#A99ABB",
  },
  dark: {
    colors: ["#DFA28F", "#9CADD9", "#A2AE99", "#B6A0BE", "#BFA78C"],
    stage: "#2B2B30",
    bridge: "#7886AF",
  },
};

export function lobeColor(id: number, theme: Theme) {
  return palettes[theme].colors[(id - 1) % colorNames.length];
}

export function substrateOpacity(settings: MaterialSettings) {
  return settings.compositing === "controlled" ? 1 : 0.4;
}

export function substrateColor(theme: Theme) {
  return palettes[theme].bridge;
}

function over(source: string, background: string, opacity: number) {
  const rgb = (color: string) =>
    [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const base = rgb(background);
  return (
    "#" +
    rgb(source)
      .map((value, i) =>
        Math.round(value * opacity + base[i] * (1 - opacity))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}

export function specimens(theme: Theme, settings: MaterialSettings) {
  const { colors, bridge, stage } = palettes[theme];
  if (settings.material === "monochrome")
    return [{ name: "Periwinkle", color: colors[1] }];
  const base = colors.map((color, index) => ({
    name: colorNames[index],
    color,
  }));
  if (settings.material === "seams") return base;
  const ground = over(bridge, stage, substrateOpacity(settings));
  return [
    ...base,
    {
      name: "Coral + periwinkle",
      color: over(
        colors[1],
        over(colors[0], ground, settings.opacity),
        settings.opacity,
      ),
    },
  ];
}
