"use client";
import { useEffect, useState, type ComponentType } from "react";
import { groups, nameOf, viewer } from "../home/fixtures";
import { useGround } from "./shell";
export function Picker() {
  const [Field, setField] = useState<ComponentType | null>(null);
  useEffect(() => {
    let active = true;
    import("./field-preview").then((module) => {
      if (active) setField(() => module.default);
    });
    return () => {
      active = false;
    };
  }, []);
  const { snapshot, selected, select, include } = useGround();
  const ids = [viewer, ...snapshot.eligibleIds];
  return (
    <section className="cg-picker">
      <div className="field-mount">
        {Field ? (
          <Field />
        ) : (
          <div className="field-placeholder" aria-hidden="true" />
        )}
      </div>
      <h3 aria-live="polite">{selected.length} selected</h3>
      <div className="cg-chips">
        {[...ids, ...selected.filter((id) => !ids.includes(id))].map((id) => (
          <button
            key={id}
            aria-pressed={selected.includes(id)}
            onClick={() => select(id)}
          >
            {ids.includes(id) ? nameOf(id) : "Unavailable participant"}{" "}
            <b aria-hidden="true">{selected.includes(id) ? "✓" : "+"}</b>
          </button>
        ))}
      </div>
      <div className="cg-groups">
        {groups.map((g) => (
          <button key={g.title} onClick={() => include(g.members)}>
            + {g.title}
          </button>
        ))}
      </div>
    </section>
  );
}
