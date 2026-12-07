import { useId } from "react";
import { createContour } from "../../field/contour";
import { fixture } from "../../field/fixtures";
import { presets, Simulation } from "../../field/simulation";

const contour = createContour();
const geometry = [2, 3, 4, 5].map((count) =>
  contour(new Simulation(fixture(count), presets["Common Ground"]).lobes, 0.42),
);
const placement = "translate(-54 -8) scale(.34)";
const aperture =
  "M9 53C9 30 26 20 43 22C58 24 68 32 86 19C86 38 76 46 61 46C48 46 35 39 22 46C16 49 13 53 9 58Z";
const counter = "M323 165a23 23 0 1 0-46 0a23 23 0 1 0 46 0Z";

export type Mark = "bridge" | "aperture" | "pinch";
export type Ink = "colour" | "mono";

export function Stamp({
  mark,
  ink,
  size,
  label,
}: {
  mark: Mark;
  ink: Ink;
  size?: number;
  label?: string;
}) {
  const clip = useId();
  const colours = ink === "colour";
  return (
    <svg
      className="identity-mark"
      viewBox="0 0 96 96"
      width={size}
      height={size}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {mark === "bridge" && (
        <>
          <defs>
            <clipPath id={clip}>
              <path d={geometry[0]} transform={placement} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>
            <rect
              width="96"
              height="96"
              fill={colours ? "var(--mark-mix)" : "currentColor"}
            />
            {colours && (
              <>
                <ellipse
                  cx="32"
                  cy="50"
                  rx="28"
                  ry="26"
                  fill="var(--id-coral)"
                  opacity=".91"
                />
                <ellipse
                  cx="64"
                  cy="46"
                  rx="28"
                  ry="26"
                  fill="var(--id-blue)"
                  opacity=".86"
                />
              </>
            )}
          </g>
        </>
      )}
      {mark === "aperture" && (
        <>
          <path
            d={aperture}
            fill={colours ? "var(--id-blue)" : "currentColor"}
          />
          <path
            d={aperture}
            transform="rotate(180 48 48)"
            fill={colours ? "var(--id-coral)" : "currentColor"}
          />
        </>
      )}
      {mark === "pinch" && (
        <>
          <defs>
            <clipPath id={clip}>
              <path
                d={geometry[1] + counter}
                clipRule="evenodd"
                transform={placement}
              />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clip})`}>
            <rect
              width="96"
              height="96"
              fill={colours ? "var(--id-blue)" : "currentColor"}
            />
            {colours && (
              <path
                d="M0 72Q37 30 96 64V96H0Z"
                fill="var(--id-coral)"
                opacity=".85"
              />
            )}
          </g>
        </>
      )}
    </svg>
  );
}

export function LobeFamily() {
  return (
    <div
      className="lobe-family"
      aria-label="Related three-, four- and five-lobe forms"
    >
      {geometry.slice(1).map((shape, index) => (
        <figure key={shape}>
          <svg
            viewBox="160 50 280 230"
            role="img"
            aria-label={`${index + 3} lobes`}
          >
            <path d={shape} fill="currentColor" />
          </svg>
          <figcaption>{index + 3} lobes</figcaption>
        </figure>
      ))}
    </div>
  );
}

function filamentPaths() {
  const filament = [];
  for (let index = 0; index < 26; index++) {
    const radius = 14 + index * 2.15;
    let path = "";
    for (let step = 0; step < 96; step++) {
      const a = (Math.PI * 2 * step) / 96;
      const r =
        radius +
        7 * Math.cos(3 * a + index * 0.13) +
        2.2 * Math.sin(6 * a + index * 0.13);
      const x = 106 + r * Math.cos(a);
      const y = 78 + 0.87 * r * Math.sin(a);
      path += (step === 0 ? "M" : "L") + x.toFixed(1) + "," + y.toFixed(1);
    }
    filament.push(path + "Z");
  }
  return filament;
}

// One deterministic motif, reused under two fixed placements.
const filaments = filamentPaths();

export function Filaments() {
  const motif = useId();
  return (
    <svg
      viewBox="0 0 330 165"
      role="img"
      aria-label="Two intersecting bundles of curved contour lines"
    >
      <defs>
        <g id={motif}>
          {filaments.map((path) => (
            <path key={path} d={path} />
          ))}
        </g>
      </defs>
      <g fill="none" strokeWidth=".66">
        <use
          href={`#${motif}`}
          stroke="var(--id-filament-a)"
          opacity=".8"
          transform="translate(16 8)"
        />
        <use
          href={`#${motif}`}
          stroke="var(--id-filament-b)"
          opacity=".76"
          transform="translate(132 7) rotate(34 106 78)"
        />
      </g>
    </svg>
  );
}

export function OverlayStudy() {
  return (
    <svg
      viewBox="0 0 330 165"
      role="img"
      aria-label="Three translucent shapes arranged around a shared centre"
    >
      <g opacity=".75">
        <path
          fill="var(--id-coral)"
          d="M46 96c-3-32 36-58 73-57 35 1 50 21 78 29 15 5 23 26 6 45-28 32-149 34-157-17Z"
        />
        <path
          fill="var(--id-blue)"
          d="M129 94c-13-34 29-72 70-72 34 0 32 29 54 43 19 12 35 20 20 46-15 27-120 42-144-17Z"
        />
        <path
          fill="var(--mark-mix)"
          d="M112 97c20-12 49-3 73-4 51-10 72 43 22 53-37 9-108-6-95-49Z"
        />
      </g>
    </svg>
  );
}

export function AlignmentStudy() {
  return (
    <svg
      viewBox="0 0 330 165"
      role="img"
      aria-label="A geometry diagram showing two curves aligning along a common axis"
    >
      <g fill="none" stroke="var(--id-rule)" strokeWidth="1">
        <path d="M20 86H309" strokeDasharray="3 4" />
        <path d="M70 39v102m185-102v102" />
      </g>
      <path
        d="M35 69H57c31 0 36 17 66 17h40c29 0 46-11 68-11h64"
        fill="none"
        stroke="var(--id-blue)"
        strokeWidth="12"
        strokeLinecap="round"
      />
      <path
        d="M35 107h28c26 0 36-21 62-21h32c29 0 40 18 75 18h63"
        fill="none"
        stroke="var(--id-coral)"
        strokeWidth="12"
        strokeLinecap="round"
        opacity=".85"
      />
      <g fill="var(--id-quiet)" fontSize="11" fontFamily="system-ui">
        <text x="70" y="32" textAnchor="middle">
          Approach
        </text>
        <text x="255" y="32" textAnchor="middle">
          Release
        </text>
        <text x="165" y="148" textAnchor="middle">
          Shared axis
        </text>
      </g>
    </svg>
  );
}
