"use client";

import { motion } from "motion/react";
import {
  useEffect,
  useId,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useReducedMotion } from "./motion-preference";

export const settle = {
  type: "spring",
  stiffness: 420,
  damping: 37,
  mass: 0.75,
} as const;
export const layoutSettle = {
  type: "spring",
  stiffness: 345,
  damping: 37,
  mass: 0.85,
} as const;

function Indicator({ id }: { id: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className="iq-indicator" aria-hidden="true" />;
  return (
    <motion.span
      className="iq-indicator"
      aria-hidden="true"
      layoutId={id}
      initial={false}
      transition={settle}
    />
  );
}

const destinations = [
  ["overview", "Home"],
  ["timetable", "Timetable"],
  ["find", "Find a Slot"],
  ["people", "People"],
] as const;
type Destination = (typeof destinations)[number][0];

export function Glyph({ destination }: { destination: Destination }) {
  const d = {
    overview: "M4 9l6-5 6 5v7H4zM8 16v-4h4v4",
    timetable: "M3.5 6h13v10h-13zM6 4v4m8-4v4M3.5 9h13",
    find: "M3 10h14M4 7v6m12-6v6M8 10a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
    people:
      "M7 10a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5m6 0a2.5 2.5 0 1 0 0-5M3 16v-1c0-1.7 1.7-3 4-3s4 1.3 4 3v1m2-4c2.3 0 4 1.3 4 3v1",
  };
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path
        d={d[destination]}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Navigation() {
  const id = useId();
  const [active, select] = useState<Destination>("overview");
  useEffect(() => {
    const fromHash = () =>
      select(
        destinations.find(([key]) => location.hash === "#" + key)?.[0] ??
          "overview",
      );
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  return (
    <nav className="iq-navigation" aria-label="Study destinations">
      {destinations.map(([key, label]) => (
        <a
          key={key}
          href={`#${key}`}
          aria-current={active === key ? "location" : undefined}
          onClick={() => select(key)}
        >
          {active === key && <Indicator id={id} />}
          <Glyph destination={key} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function Segments<T extends string>({
  label,
  options,
  value,
  choose,
}: {
  label: string;
  options: readonly T[];
  value: T;
  choose: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className="iq-segment-field">
      <legend className="sr-only">{label}</legend>
      <div className="iq-segments">
        {options.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name={id}
              checked={value === option}
              onChange={() => choose(option)}
            />
            <span className="iq-segment-face">
              {value === option && <Indicator id={id} />}
              <span>{option}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ContinuousTabs<T extends string>({
  label,
  tabs,
  value,
  choose,
  panels,
}: {
  label: string;
  tabs: readonly T[];
  value: T;
  choose: (value: T) => void;
  panels: Record<T, ReactNode>;
}) {
  const id = useId();
  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = tabs.length - 1;
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    choose(tabs[target]);
    document.getElementById(id + "-tab-" + target)?.focus();
  }
  return (
    <div className="iq-tabs">
      <div role="tablist" aria-label={label} className="iq-segments">
        {tabs.map((tab, index) => (
          <button
            key={tab}
            id={id + "-tab-" + index}
            type="button"
            role="tab"
            tabIndex={value === tab ? 0 : -1}
            aria-selected={value === tab}
            aria-controls={id + "-panel-" + index}
            onClick={() => choose(tab)}
            onKeyDown={(event) => move(event, index)}
          >
            {value === tab && <Indicator id={id} />}
            <span>{tab}</span>
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab}
          id={id + "-panel-" + index}
          role="tabpanel"
          aria-labelledby={id + "-tab-" + index}
          tabIndex={value === tab ? 0 : -1}
          hidden={value !== tab}
        >
          {panels[tab]}
        </div>
      ))}
    </div>
  );
}
