import { useId } from "react";
import { COUNTERFORM, WORDMARK } from "./paths";

/** The hole that turns the three lobes into a counterform. */
const COUNTER = "M323 165a23 23 0 1 0-46 0a23 23 0 1 0 46 0Z";

/**
 * The three-lobed counterform symbol ("pinch" in the identity study).
 * Decorative unless given a label. `tone="mono"` uses currentColor;
 * `tone="colour"` fills the lobes with periwinkle and a coral wash.
 */
export function BrandMark({
  size = 28,
  tone = "mono",
  label,
  className,
}: {
  size?: number;
  tone?: "mono" | "colour";
  label?: string;
  className?: string;
}) {
  const clip = useId();
  return (
    <svg
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <defs>
        <clipPath id={clip}>
          <path
            d={COUNTERFORM + COUNTER}
            clipRule="evenodd"
            transform="translate(-54 -8) scale(.34)"
          />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect
          width="96"
          height="96"
          fill={tone === "colour" ? "var(--cg-blue)" : "currentColor"}
        />
        {tone === "colour" && (
          <path
            d="M0 72Q37 30 96 64V96H0Z"
            fill="var(--cg-coral)"
            opacity=".85"
          />
        )}
      </g>
    </svg>
  );
}

/**
 * The Soft Join wordmark: "slotsync" with a periwinkle stroke joined by a
 * coral segment beneath it. The SVG carries the accessible name
 * "SlotSync", so links that contain only the wordmark still have a name.
 * Height follows the font size (1em of letters).
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 28 336 116"
      role="img"
      aria-label="SlotSync"
      focusable="false"
      className={className}
      style={{ height: "1.16em", width: "auto" }}
    >
      <path d={WORDMARK} fill="currentColor" />
      <g
        transform="translate(0 104.8) scale(1.865)"
        fill="none"
        strokeWidth="3.5"
        strokeLinecap="round"
      >
        <path d="M12 8Q39 19 75 12T137 9q13 4 31-2" stroke="var(--cg-blue)" />
        <path d="M75 12q13-3 29-5" stroke="var(--cg-coral)" />
      </g>
    </svg>
  );
}
