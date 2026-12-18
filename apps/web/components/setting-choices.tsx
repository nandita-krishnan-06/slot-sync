"use client";

import { useState, useSyncExternalStore, type MouseEvent } from "react";
import { Icon, type IconName } from "@/components/icons";
import {
  motionAllowed,
  motionChoice,
  REDUCED_MOTION_QUERY,
} from "@/lib/motion";

export type Choice = { value: string; label: string; icon: IconName };

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** "light" or "dark": what a theme choice looks like on this device. */
function looks(theme: string | undefined) {
  if (theme === "light" || theme === "dark") return theme;
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/**
 * The theme switch's ink splash (Task 037a, Motion kit): the new theme
 * spills out from the pressed button through a view transition masked by
 * an ink splat (globals.css, data-ink). Returns false when it can't run,
 * and the form then submits as usual: no View Transitions in the browser,
 * the Motion setting says still, or the page would look the same.
 */
function splash(button: HTMLButtonElement, theme: string) {
  const root = document.documentElement;
  if (
    typeof document.startViewTransition !== "function" ||
    looks(root.dataset.theme) === looks(theme) ||
    !motionAllowed(
      motionChoice(root),
      window.matchMedia(REDUCED_MOTION_QUERY).matches,
    )
  )
    return false;
  const box = button.getBoundingClientRect();
  root.style.setProperty("--ink-x", `${box.left + box.width / 2}px`);
  root.style.setProperty("--ink-y", `${box.top + box.height / 2}px`);
  root.dataset.ink = "";
  const transition = document.startViewTransition(() => {
    root.dataset.theme = theme;
  });
  transition.finished.finally(() => {
    delete root.dataset.ink;
    root.style.removeProperty("--ink-x");
    root.style.removeProperty("--ink-y");
    // Save the choice once the ink has settled, so the page's refresh
    // doesn't interrupt it.
    button.form?.requestSubmit(button);
  });
  return true;
}

/** Shows the choice before the server has saved it. */
function showNow(name: "theme" | "motion", value: string) {
  document.documentElement.dataset[name] = value;
}

/**
 * A setting with a few choices, like Theme or Motion (Task 034 plan D3,
 * Task 037a plan D4): one submit button per choice in one form, so it
 * works without JavaScript and saves the choice in a cookie on the
 * server. The chosen one is marked with aria-pressed and a tick-like bar,
 * not colour alone. With JavaScript the page changes at once, and the
 * theme spills in like ink.
 */
export function SettingChoices({
  label,
  name,
  current,
  choices,
  action,
}: {
  label: string;
  name: "theme" | "motion";
  current: string;
  choices: Choice[];
  action: (formData: FormData) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(current);

  function choose(event: MouseEvent<HTMLButtonElement>, value: string) {
    const button = event.currentTarget;
    setChosen(value);
    if (name === "theme" && splash(button, value)) {
      event.preventDefault();
      return;
    }
    showNow(name, value);
  }

  return (
    <form
      action={action}
      role="group"
      aria-label={label}
      className="grid gap-1.5"
    >
      <span aria-hidden="true" className="text-xs font-bold text-ink-quiet">
        {label}
      </span>
      <div className="grid grid-cols-3 gap-1 rounded-[0.875rem] bg-sheet p-1">
        {choices.map((choice) => {
          const pressed = chosen === choice.value;
          return (
            <button
              key={choice.value}
              type="submit"
              name={name}
              value={choice.value}
              aria-pressed={pressed}
              onClick={(event) => choose(event, choice.value)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-[0.625rem] px-1 text-xs font-semibold transition-[background-color,color,box-shadow,scale] duration-(--duration-snap) ease-(--ease-snap) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus active:scale-95 ${
                pressed
                  ? "bg-raised text-ink shadow-[0_1px_3px_rgb(41_51_69/0.16)]"
                  : "text-ink-quiet hover:text-ink"
              }`}
            >
              <Icon name={choice.icon} size={16} />
              {choice.label}
            </button>
          );
        })}
      </div>
      {name === "motion" ? <MotionTip chosen={chosen} /> : null}
    </form>
  );
}

function subscribeReduced(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Plan D4's tip: under Match device, a device that asks for reduced
 * motion keeps SlotSync still, which looked like a broken button before.
 */
function MotionTip({ chosen }: { chosen: string }) {
  const reduced = useSyncExternalStore(
    subscribeReduced,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
  if (chosen !== "system" || !reduced) return null;
  return (
    <p className="text-xs leading-snug text-ink-quiet">
      Your device asks for less motion, so SlotSync stays still. Choose On to
      see it move.
    </p>
  );
}
