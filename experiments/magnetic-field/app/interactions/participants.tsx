"use client";

import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FieldStage } from "../field-stage";
import { mountField } from "../../field/controller";
import { participants, toggle } from "../../field/fixtures";
import { defaultMaterial, type Theme } from "../../field/materials";
import { presets } from "../../field/simulation";
import { layoutSettle } from "./controls";
import { useReducedMotion } from "./motion-preference";

const roster = participants.slice(0, 6);
const initial = [1, 2];

export function ParticipantStudy({ theme }: { theme: Theme }) {
  const [ids, setIds] = useState(initial);
  const stage = useRef<SVGSVGElement>(null);
  const field = useRef<ReturnType<typeof mountField> | null>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const pendingFocus = useRef<number | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const preview = mountField(
      stage.current!,
      initial,
      presets["Common Ground"],
      () => {},
    );
    field.current = preview;
    return () => {
      preview.dispose();
      field.current = null;
    };
  }, []);
  useEffect(() => {
    field.current?.setAppearance(defaultMaterial, theme);
  }, [theme]);
  useLayoutEffect(() => {
    if (pendingFocus.current !== null) {
      buttons.current.get(pendingFocus.current)?.focus({ preventScroll: true });
      pendingFocus.current = null;
    }
  }, [ids]);

  function change(id: number, eventTarget: HTMLButtonElement) {
    if (document.activeElement === eventTarget) pendingFocus.current = id;
    const next = toggle(ids, id);
    field.current?.select(next);
    setIds(next);
  }

  const ordered = [...roster].sort(
    (a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)),
  );
  return (
    <section className="iq-selection" aria-labelledby="participant-study">
      <div className="iq-row">
        <h3 id="participant-study">Select participants</h3>
        <output aria-live="polite">{ids.length} selected</output>
      </div>
      <div className="iq-select-body">
        <div>
          <ul className="iq-roster">
            {ordered.map(({ id, name }) => {
              const selected = ids.includes(id);
              return (
                <motion.li
                  key={id}
                  layout={reduced ? false : "position"}
                  transition={layoutSettle}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={(event) => change(id, event.currentTarget)}
                    ref={(button) => {
                      if (button) buttons.current.set(id, button);
                      else buttons.current.delete(id);
                    }}
                  >
                    <span className="iq-avatar" aria-hidden="true">
                      {name
                        .split(" ")
                        .map((word) => word[0])
                        .join("")}
                    </span>
                    <span>{name}</span>
                    <span className="iq-check" aria-hidden="true">
                      {selected ? "✓" : "+"}
                    </span>
                  </button>
                </motion.li>
              );
            })}
          </ul>
          <ul className="iq-selected" aria-label="Selected participants">
            {roster
              .filter(({ id }) => ids.includes(id))
              .map(({ id, name }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-label={"Remove " + name}
                    onClick={(event) => change(id, event.currentTarget)}
                  >
                    {name.split(" ")[0]} <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
        <figure className="iq-field">
          <FieldStage stageRef={stage} />
          <figcaption>
            Selection preview only. Availability is not evaluated here.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
