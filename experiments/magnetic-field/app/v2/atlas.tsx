"use client";
import { useId } from "react";
// Cross sections of a folded ribbon. Each successive loop turns around the same two foci.
const form =
  "M-106 -18C-103 -60 -62 -84 -11 -70S90 -51 115 -11 97 45 49 60 -21 80 -62 53 -116 25 -106 -18Z";
const loops = Array.from({ length: 42 }, (_, i) => {
  const u = i / 41;
  return `translate(${(155 + u * 33).toFixed(2)} ${(122 - 9 * Math.sin(Math.PI * u)).toFixed(2)}) rotate(${(-39 + u * 95).toFixed(2)}) scale(1 ${(1 - 0.16 * Math.sin(Math.PI * u)).toFixed(3)})`;
});
export function Atlas({ phase = 0 }: { phase?: number }) {
  const id = useId();
  return (
    <svg
      className="cg-atlas"
      viewBox="0 0 350 245"
      aria-hidden="true"
      data-phase={phase % 5}
      onPointerMove={(e) => {
        if (
          e.pointerType === "mouse" &&
          matchMedia("(prefers-reduced-motion:no-preference)").matches
        ) {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty(
            "--tilt",
            ((e.clientX - r.left) / r.width) * 8 - 4 + "deg",
          );
        }
      }}
      onPointerLeave={(e) => e.currentTarget.style.removeProperty("--tilt")}
    >
      <defs>
        <path id={id + "-fold"} d={form} />
        <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".65" fill="currentColor" />
        </pattern>
      </defs>
      <g className="atlas-turn">
        <use
          href={`#${id}-fold`}
          className="atlas-ink a"
          transform={loops[2]}
        />
        <use
          href={`#${id}-fold`}
          className="atlas-ink b"
          transform={loops[39]}
        />
        <use
          href={`#${id}-fold`}
          transform={loops[21]}
          fill={`url(#${id})`}
          opacity=".38"
        />
        <g fill="none" stroke="currentColor" strokeWidth=".52">
          {loops.map((d, i) => (
            <use key={i} href={`#${id}-fold`} transform={d} />
          ))}
        </g>
      </g>
    </svg>
  );
}
