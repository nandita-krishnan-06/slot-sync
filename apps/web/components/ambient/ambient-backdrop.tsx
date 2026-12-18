"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { watchAmbient } from "@/lib/ambient";
import { useMotionAllowed } from "@/lib/use-motion";
import "./ambient.css";

// WebGL, so it is downloaded only on devices that will show it. It draws
// at one pixel per CSS pixel (dpr 1): soft lines need no more, and it is
// four times less work on high-density screens.
const CursorGrid = dynamic(() => import("@/components/react-bits/CursorGrid"), {
  ssr: false,
});

const FINE_POINTER = "(hover: hover) and (pointer: fine)";

function subscribeMedia(query: string) {
  return (onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  };
}
const subscribeFine = subscribeMedia(FINE_POINTER);
const subscribeScheme = subscribeMedia("(prefers-color-scheme: dark)");

function subscribeColours(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const stop = subscribeScheme(onChange);
  return () => {
    observer.disconnect();
    stop();
  };
}

/** The theme's coral and accent, which change with Light and Dark. */
function colours() {
  const style = getComputedStyle(document.documentElement);
  return [
    style.getPropertyValue("--cg-coral").trim(),
    style.getPropertyValue("--cg-accent").trim(),
    style.colorScheme,
  ].join(" ");
}

/**
 * The ambient layer behind every signed-in page (Task 037a): drifting
 * colour orbs that lean away from the cursor, and on computers with a
 * mouse, the React Bits CursorGrid lighting the timetable-like grid under
 * the pointer. All of it is decorative and hidden from assistive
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
  const palette = useSyncExternalStore(subscribeColours, colours, () => "");
  const [coral, accent, scheme] = palette.split(" ");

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
      {moving && fine && coral ? (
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
