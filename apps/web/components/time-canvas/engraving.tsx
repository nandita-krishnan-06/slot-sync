/**
 * The engraving in the gap you're in now (Task 034h, plan D9): a stack of
 * curved lines that press in when the canvas appears and then breathe
 * slowly while the ambient layer runs. Ported from the Common Ground V2
 * prototype (experiment/magnetic-field at 722c201, app/v2/engraving.tsx),
 * with every third line so it reads at lane height. Decorative only: the
 * mark's own text says "Free" and "Now".
 */

// Each line touches the same two cuts. Only the displacement above the
// baseline varies.
const line = (i: number) => {
  const p = i / 36;
  return `M0 148 C${10 + 52 * p} ${112 - 110 * p} ${10 + 38 * p} ${-47 + 108 * p} ${49 + 15 * p} ${37 + 62 * p} S${94 - 26 * p} ${135 - 108 * p} 100 148`;
};
const LINES = Array.from({ length: 13 }, (_, i) => line(i * 3));
const BACK = line(0) + "L0 148Z";
const FRONT = line(32) + "L0 148Z";

export function Engraving() {
  return (
    <svg
      className="tc-engraving"
      viewBox="0 0 100 150"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      data-testid="tc-engraving"
    >
      <g>
        <path d={BACK} fill="var(--cg-coral)" opacity=".5" />
        <path d={FRONT} fill="var(--cg-blue)" opacity=".5" />
        {LINES.map((d) => (
          <path
            key={d}
            d={d}
            fill="none"
            stroke="var(--cg-indigo)"
            strokeWidth=".65"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </g>
    </svg>
  );
}
