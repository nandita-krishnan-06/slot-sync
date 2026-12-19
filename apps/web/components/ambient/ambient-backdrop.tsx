"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { watchAmbient } from "@/lib/ambient";
import { useMotionAllowed } from "@/lib/use-motion";
import { useThemeColours } from "@/lib/use-theme-colours";
import "./ambient.css";

// WebGL, so it is downloaded only on devices that will show it. It draws
// at one pixel per CSS pixel (dpr 1): soft lines need no more, and it is
// four times less work on high-density screens.
const CursorGrid = dynamic(() => import("@/components/react-bits/CursorGrid"), {
  ssr: false,
});

const FINE_POINTER = "(hover: hover) and (pointer: fine)";

function subscribeFine(onChange: () => void) {
  const media = window.matchMedia(FINE_POINTER);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

// One showpiece effect per screen (plan, component picks): Find has its
// MetaBalls bubbles and Timetable its gooey tabs, so the grid stays off.
const OWN_EFFECT = ["/find", "/timetable"];

/**
 * The ambient layer behind every signed-in page (Task 037a): drifting
 * colour orbs that lean away from the cursor, and on computers with a
 * mouse, the React Bits CursorGrid lighting the timetable-like grid under
 * the pointer (not on pages with their own WebGL effect, such as Find). All of it is decorative and hidden from assistive
 * technology. It follows the Motion setting: when things may not move,
 * the orbs stand still, the grid is not loaded and the cursor is ignored.
 */
export function AmbientBackdrop() {
  const layer = useRef<HTMLDivElement>(null);
  const moving = useMotionAllowed();
  const fine = useSyncExternalStore(
    subscribeFine,
    () => window.matchMedia(FINE_POINTER).matches,
    () => false,
  );
  const [coral, accent, scheme] = useThemeColours(["coral", "accent"]);
  const pathname = usePathname() ?? "";
  const grid = !OWN_EFFECT.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  useEffect(() => {
    const element = layer.current;
    if (!element) return;
    return watchAmbient(element);
  }, []);

  // The orbs lean away from the cursor, at most once a frame.
  useEffect(() => {
    const element = layer.current;
    if (!element || !moving || !fine) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      element.style.setProperty("--ambient-x", `${x}px`);
      element.style.setProperty("--ambient-y", `${y}px`);
    };
    const move = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
      element.style.removeProperty("--ambient-x");
      element.style.removeProperty("--ambient-y");
    };
  }, [moving, fine]);

  return (
    <div
      ref={layer}
      className="ambient"
      aria-hidden="true"
      data-testid="ambient"
    >
      <div className="ambient-orbs">
        <i />
        <i />
        <i />
      </div>
      {moving && fine && grid && coral ? (
        <CursorGrid
          className="ambient-grid"
          cellSize={44}
          color={coral}
          gridColor={accent}
          lightMode={scheme !== "dark"}
          radius={150}
          gridOpacity={0}
          spotlight={0.55}
          maxOpacity={0.6}
          fillOpacity={0.14}
          holdTime={150}
          fadeDuration={900}
          edgeFade={0}
          clickPulse={false}
          intro={false}
          dpr={1}
        />
      ) : null}
    </div>
  );
}
