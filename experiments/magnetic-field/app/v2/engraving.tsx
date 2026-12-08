"use client";
import { useId, type CSSProperties } from "react";
import { day, position, timeText } from "../home/fixtures";
import { useGround } from "./shell";
// Each line touches the same two cuts. Only the displacement above the baseline varies.
const paths = Array.from({ length: 37 }, (_, i) => {
  const p = i / 36;
  return `M0 148 C${10 + 52 * p} ${112 - 110 * p} ${10 + 38 * p} ${-47 + 108 * p} ${49 + 15 * p} ${37 + 62 * p} S${94 - 26 * p} ${135 - 108 * p} 100 148`;
});
export function Engraving({ zoom }: { zoom: boolean }) {
  const { minute, book, snapshot, selected } = useGround(),
    id = useId();
  const end =
    book.original && book.confirmed ? snapshot.currentFree?.span[1] : undefined;
  if (!end) return null;
  const domain = zoom && minute < day[1] ? ([minute, day[1]] as const) : day,
    x = position(minute, domain),
    right = position(end, domain);
  return (
    <div className="engraving-track" aria-hidden="true">
      <div
        className="engraving"
        style={
          {
            left: x + "%",
            width: right - x + "%",
            "--lift": 1 - Math.min(0.18, (selected.length - 1) * 0.035),
          } as CSSProperties
        }
      >
        <svg viewBox="0 0 100 150" preserveAspectRatio="none">
          <defs>
            <path id={id} d={paths[0] + "L0 148Z"} />
          </defs>
          <g key={zoom + "-" + snapshot.label}>
            <use href={`#${id}`} fill="var(--coral)" opacity=".74" />
            <path d={paths[32] + "L0 148Z"} fill="var(--blue)" opacity=".74" />
            {paths.map((d, i) => (
              <path
                d={d}
                key={i}
                fill="none"
                stroke="var(--indigo)"
                strokeWidth=".65"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
        </svg>
        <b>{timeText(end)}</b>
      </div>
    </div>
  );
}
