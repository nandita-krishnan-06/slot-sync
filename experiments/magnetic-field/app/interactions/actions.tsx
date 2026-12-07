"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Segments } from "./controls";
import { useReducedMotion } from "./motion-preference";

const actions = [
  {
    id: "save",
    label: "Save timetable",
    retry: "Retry save",
    pending: "Saving sample…",
    success: "Sample saved.",
    failure: "Save failed.",
  },
  {
    id: "confirm",
    label: "Confirm timetable",
    retry: "Retry confirmation",
    pending: "Confirming sample…",
    success: "Sample confirmed.",
    failure: "Confirmation failed.",
  },
  {
    id: "copy",
    label: "Copy available slot",
    retry: "Retry copy",
    pending: "Copying sample…",
    success: "Copy simulated.",
    failure: "Copy failed.",
  },
  {
    id: "search",
    label: "Retry search",
    retry: "Retry search",
    pending: "Retrying sample…",
    success: "Sample retry complete.",
    failure: "Sample search failed.",
  },
] as const;

type Outcome = "Success" | "Failure";
type Phase = "idle" | "pending" | "success" | "failure";

function Action({
  action,
  outcome,
}: {
  action: (typeof actions)[number];
  outcome: Outcome;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduce = useReducedMotion();
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  function run() {
    if (timer.current !== null) return;
    setPhase("pending");
    // The fixture supplies a deterministic response after a brief simulated I/O interval.
    timer.current = setTimeout(() => {
      timer.current = null;
      setPhase(outcome === "Success" ? "success" : "failure");
    }, 360);
  }
  return (
    <div className="iq-action">
      <button
        type="button"
        data-phase={phase}
        aria-disabled={phase === "pending" || undefined}
        onClick={run}
      >
        <span>{phase === "failure" ? action.retry : action.label}</span>
        <span className="iq-action-glyph" aria-hidden="true">
          <AnimatePresence initial={false}>
            <motion.span
              key={phase}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.11 }}
            >
              {
                { idle: "↗", pending: "···", success: "✓", failure: "↻" }[
                  phase
                ]
              }
            </motion.span>
          </AnimatePresence>
        </span>
      </button>
      <p role="status">{phase === "idle" ? "" : action[phase]}</p>
    </div>
  );
}

export function ActionStudies() {
  const [outcome, setOutcome] = useState<Outcome>("Success");
  return (
    <div className="iq-action-studies">
      <div className="iq-row">
        <h3>Action outcomes</h3>
        <Segments
          label="Simulated action outcome"
          options={["Success", "Failure"] as const}
          value={outcome}
          choose={setOutcome}
        />
      </div>
      <div className="iq-action-list">
        {actions.map((action) => (
          <Action key={action.id} action={action} outcome={outcome} />
        ))}
      </div>
    </div>
  );
}
