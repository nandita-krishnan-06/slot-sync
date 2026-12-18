"use client";

import { useSyncExternalStore } from "react";
import {
  motionAllowed,
  motionChoice,
  REDUCED_MOTION_QUERY,
} from "@/lib/motion";

/*
 * Whether things may move right now, for components that animate from
 * JavaScript (canvas, WebGL), which the global CSS rule in globals.css
 * cannot stop. It follows data-motion on <html> (the Motion setting, Task
 * 037a plan D4) and the device's reduced-motion setting, and re-renders
 * when either changes.
 */
function subscribe(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-motion"],
  });
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

function snapshot() {
  return motionAllowed(
    motionChoice(document.documentElement),
    window.matchMedia(REDUCED_MOTION_QUERY).matches,
  );
}

/** False on the server and during hydration, so nothing moves too early. */
export function useMotionAllowed(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
