"use client";

import { useEffect, useId, useRef } from "react";
import { mountField } from "@/lib/field/controller";
import type { Theme } from "@/lib/field/materials";
import { motionPaused } from "@/lib/motion";
import { height, width } from "@/lib/field/simulation";
import "./magnetic-field.css";

/** The theme in use: data-theme on <html>, or the device for "system". */
function currentTheme(): Theme {
  const chosen = document.documentElement.dataset.theme;
  if (chosen === "light" || chosen === "dark") return chosen;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

/**
 * The Magnetic Field (Task 034g, plan D7): one soft shape per picked
 * person, up to six, that springs together as people are picked. It is
 * decorative and says nothing about free time, so it is hidden from
 * assistive technology; the picker's own text says who is picked.
 *
 * Ported from experiment/magnetic-field at 722c201 (app/field-stage.tsx and
 * app/v2/field-preview.tsx) with the owner-approved Common Ground preset.
 */
export function MagneticField({ ids }: { ids: number[] }) {
  // An id usable inside url(#...) references.
  const id = "mf" + useId().replace(/[^\w-]/g, "");
  const stage = useRef<SVGSVGElement>(null);
  const field = useRef<ReturnType<typeof mountField> | null>(null);
  const initial = useRef(ids);

  useEffect(() => {
    const svg = stage.current;
    if (!svg) return;
    const root = document.documentElement;
    const f = mountField(
      svg,
      initial.current,
      currentTheme(),
      motionPaused(root),
    );
    field.current = f;
    // Follow the theme and Pause motion switches, and the device.
    const sync = () => {
      f.setTheme(currentTheme());
      f.setPaused(motionPaused(root));
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["data-theme", "data-motion"],
    });
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      scheme.removeEventListener("change", sync);
      f.dispose();
      field.current = null;
    };
  }, []);

  useEffect(() => field.current?.select(ids), [ids]);

  return (
    <svg
      ref={stage}
      className="mf-svg"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
      data-testid="magnetic-field"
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
      </defs>
      <g className="mf-guides" fill="none">
        <path
          className="mf-grid"
          d="M42 165h516M300 29v272M155 165v-6m72 6v-4m146 4v-4m72 4v-6m-145-62h6m-6 136h6"
        />
        <path
          className="mf-corners"
          d="M42 58V42h16m484 0h16v16m0 214v16h-16m-484 0H42v-16"
        />
        <circle className="mf-center" cx="300" cy="165" r="14" />
      </g>
      <g className="mf-zero" transform="translate(300 147)">
        <path d="M-80 25c0-23 18-42 40-42h29v17c-14 0-25 11-25 25Z" />
        <path d="M80-25c0 23-18 42-40 42H11V0c14 0 25-11 25-25Z" />
      </g>
      <g mask={`url(#${id}-matte)`}>
        <rect data-underpaint="" width={width} height={height} />
        <g data-overlap="" />
      </g>
    </svg>
  );
}
