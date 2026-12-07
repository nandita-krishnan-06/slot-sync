"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const query = "(prefers-reduced-motion: reduce)";
const MotionPreferenceContext = createContext(false);

function subscribe(update: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

function readPreference() {
  return matchMedia(query).matches;
}

export function MotionPreference({ children }: { children: ReactNode }) {
  const reduced = useSyncExternalStore(subscribe, readPreference, () => false);
  return (
    <MotionPreferenceContext.Provider value={reduced}>
      {children}
    </MotionPreferenceContext.Provider>
  );
}

export function useReducedMotion() {
  return useContext(MotionPreferenceContext);
}
