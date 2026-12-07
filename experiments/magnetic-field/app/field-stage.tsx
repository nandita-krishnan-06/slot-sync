import { useId, type Ref } from "react";
import { height, width } from "../field/simulation";

export function FieldStage({ stageRef }: { stageRef: Ref<SVGSVGElement> }) {
  const id = useId();
  return (
    <svg
      ref={stageRef}
      className="field-svg"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      data-testid="field-svg"
    >
      <defs>
        <filter
          id={id + "-liquid"}
          x="0"
          y="0"
          width={width}
          height={height}
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation="10" />
          <feColorMatrix
            type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8.7"
          />
        </filter>
        <g data-metaballs="" id={id + "-blobs"} />
        <path
          data-contour=""
          id={id + "-contour"}
          fillRule="evenodd"
          clipRule="evenodd"
        />
        <mask
          id={id + "-matte"}
          x="0"
          y="0"
          width={width}
          height={height}
          maskUnits="userSpaceOnUse"
          style={{ maskType: "alpha" }}
        >
          <use href={`#${id}-blobs`} filter={`url(#${id}-liquid)`} />
        </mask>
        <clipPath id={id + "-contour-clip"}>
          <use href={`#${id}-contour`} />
        </clipPath>
      </defs>
      <g className="plot-guides" fill="none">
        <path
          className="plot-grid"
          d="M42 165h516M300 29v272M155 165v-6m72 6v-4m146 4v-4m72 4v-6m-145-62h6m-6 136h6"
        />
        <path
          className="plot-corners"
          d="M42 58V42h16m484 0h16v16m0 214v16h-16m-484 0H42v-16"
        />
        <circle className="plot-center" cx="300" cy="165" r="14" />
      </g>
      <g className="zero-forms" transform="translate(300 147)">
        <path d="M-80 25c0-23 18-42 40-42h29v17c-14 0-25 11-25 25Z" />
        <path d="M80-25c0 23-18 42-40 42H11V0c14 0 25-11 25-25Z" />
      </g>
      <use
        className="fluid"
        data-mono-a=""
        href={`#${id}-blobs`}
        filter={`url(#${id}-liquid)`}
      />
      <use className="fluid" data-mono-b="" href={`#${id}-contour`} />
      <g data-colour-layer="" style={{ display: "none" }}>
        <rect data-underpaint="" width={width} height={height} />
        <g data-overlap="" />
        <g data-seams="" />
      </g>
    </svg>
  );
}
