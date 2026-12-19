"use client";

import { useSyncExternalStore } from "react";

/*
 * Common Ground colours read from the page's CSS variables, for drawings
 * that cannot use CSS (WebGL). They change with Light and Dark, so the hook
 * re-renders when data-theme or the device's colour scheme changes.
 */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  media.addEventListener("change", onChange);
  return () => {
    observer.disconnect();
    media.removeEventListener("change", onChange);
  };
}

/**
 * The values of `--cg-<name>` for each name, plus the colour scheme last,
 * joined by spaces (a string, so React can compare snapshots). Empty on the
 * server and during hydration.
 */
export function useThemeColours(names: readonly string[]): string[] {
  const key = names.join(" ");
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const style = getComputedStyle(document.documentElement);
      return [
        ...key
          .split(" ")
          .map((n) => style.getPropertyValue(`--cg-${n}`).trim()),
        style.colorScheme,
      ].join(" ");
    },
    () => "",
  );
  return value ? value.split(" ") : [];
}
