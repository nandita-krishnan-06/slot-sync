"use client";

import dynamic from "next/dynamic";
import { useMotionAllowed } from "@/lib/use-motion";
import { useThemeColours } from "@/lib/use-theme-colours";
import { HUES, type Hue } from "@/lib/find-colors";

// WebGL, so it downloads after the page is usable and never on the server.
const MetaBalls = dynamic(() => import("@/components/react-bits/MetaBalls"), {
  ssr: false,
});

/**
 * Who you've picked, as merging bubbles (Task 037b; React Bits MetaBalls,
 * solid style, as Nandita chose on 18 Dec). One ball per person in their
 * colour; picking someone grows their ball and it drifts in to merge with
 * the others, unpicking shrinks it away. There is no cursor ball: the
 * balls only lean towards the pointer and scatter when clicked. When things
 * may not move (the Motion setting), it is a still picture. Decorative:
 * the avatars above say the same in words.
 */
export function PeopleField({
  hues,
  active,
  label,
}: {
  /** Every person in the picker, in order, you first. */
  hues: Hue[];
  active: boolean[];
  label: string;
}) {
  const moving = useMotionAllowed();
  const palette = useThemeColours(HUES);
  const colour = new Map(HUES.map((hue, i) => [hue, palette[i]]));
  const picked = active.filter(Boolean).length;
  const ready = palette.length > 0;

  return (
    <div className="find-field" aria-hidden="true">
      {ready ? (
        <MetaBalls
          className="find-field-canvas"
          colors={hues.map((hue) => colour.get(hue) ?? "#9eb9df")}
          active={active}
          ballRadius={4}
          cursorBallSize={0}
          clumpFactor={Math.max(0.8, 1.4 - picked * 0.1)}
          animationSize={30}
          variant="solid"
          motion="orbit"
          speed={0.3}
          enableTransparency
          enableMouseInteraction={moving}
          clickBurst={moving}
          intro={false}
          paused={!moving}
          dpr={1.5}
        />
      ) : null}
      <span className="find-field-label">{label}</span>
    </div>
  );
}
