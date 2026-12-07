"use client";

import Link from "next/link";

import { useEffect, useId, useRef, useState } from "react";
import { FieldStage } from "./field-stage";
import { MaterialTuning } from "./material-tuning";
import {
  defaultMaterial,
  materialNames,
  type Material,
  type MaterialSettings,
  type Theme,
} from "../field/materials";
import { mountField } from "../field/controller";
import {
  fixture,
  fixtureCounts,
  participants,
  startingCount,
  toggle,
} from "../field/fixtures";
import type { Renderer } from "../field/renderers";
import { presets, type Tuning } from "../field/simulation";

const start = fixture(startingCount);
const defaultPreset = "Common Ground";
type Preset = keyof typeof presets;
type Marker = Preset | "Custom";

const tuningControls = [
  { key: "stiffness", label: "Stiffness", min: 60, max: 280, step: 5 },
  { key: "damping", label: "Damping", min: 12, max: 40, step: 1 },
  { key: "mass", label: "Mass", min: 0.65, max: 1.65, step: 0.05 },
  { key: "attraction", label: "Attraction", min: 0.65, max: 1.4, step: 0.05 },
  { key: "speed", label: "Convergence speed", min: 0.6, max: 1.35, step: 0.05 },
  { key: "bridge", label: "Bridge threshold", min: 0.3, max: 0.7, step: 0.02 },
  { key: "cursor", label: "Cursor response", min: 0, max: 0.03, step: 0.005 },
  {
    key: "entryDistance",
    label: "Entry distance multiplier",
    min: 0.75,
    max: 1.55,
    step: 0.05,
  },
  {
    key: "exitDistance",
    label: "Exit distance multiplier",
    min: 0.75,
    max: 1.65,
    step: 0.05,
  },
  {
    key: "directionalStretch",
    label: "Directional stretch multiplier",
    min: 0.75,
    max: 1.3,
    step: 0.05,
  },
  { key: "complexity", label: "Persistent lobes", min: 2, max: 6, step: 1 },
] as const;

function displayValue(key: keyof Tuning, value: number) {
  if (key === "cursor") return Math.round(value * 1000) / 10 + "%";
  if (
    key === "speed" ||
    key === "attraction" ||
    key === "entryDistance" ||
    key === "exitDistance" ||
    key === "directionalStretch"
  )
    return value.toFixed(2) + "×";
  if (key === "bridge" || key === "mass") return value.toFixed(2);
  return String(value);
}

function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 31 27" className="brand-mark">
      <path d="M2 14C2 7 8 3 14 5c5 2 6 6 9 7 2 1 5 0 6-2C29 5 25 2 20 2M29 13c0 7-6 11-12 9-5-2-6-6-9-7-2-1-5 0-6 2 0 5 4 8 9 8" />
    </svg>
  );
}

export function Laboratory() {
  const id = useId();
  const stage = useRef<SVGSVGElement>(null);
  const field = useRef<ReturnType<typeof mountField> | null>(null);
  const replaySource = useRef(fixture(1));
  const [ids, setIds] = useState(start);
  const [fixtureValue, setFixtureValue] = useState(String(startingCount));
  const [renderer, setRenderer] = useState<Renderer>("metaballs");
  const [theme, setTheme] = useState<Theme>("light");
  const [appearance, setAppearance] = useState(defaultMaterial);
  const [reduced, setReduced] = useState(false);
  const [preset, setPreset] = useState<Marker>(defaultPreset);
  const [tuning, setTuning] = useState<Tuning>(presets[defaultPreset]);
  const [playback, setPlayback] = useState<
    "idle" | "playing" | "reduced" | "offscreen"
  >("idle");

  useEffect(() => {
    const instance = mountField(
      stage.current!,
      start,
      presets[defaultPreset],
      () => setPlayback("idle"),
    );
    field.current = instance;
    return () => {
      instance.dispose();
      field.current = null;
    };
  }, []);

  function cancelPlayback() {
    field.current?.cancelReplay();
    setPlayback("idle");
  }

  function select(next: number[], nextFixture: string) {
    setPlayback("idle");
    if (ids.join(",") !== next.join(",")) replaySource.current = ids;
    setIds(next);
    setFixtureValue(nextFixture);
    field.current?.select(next);
  }

  function chooseRenderer(next: Renderer) {
    cancelPlayback();
    setRenderer(next);
    field.current?.chooseRenderer(next);
  }

  function chooseMaterial(next: MaterialSettings) {
    setAppearance(next);
    field.current?.setAppearance(next, theme);
  }

  function choosePreset(next: Preset) {
    cancelPlayback();
    setPreset(next);
    setTuning(presets[next]);
    field.current?.tune(presets[next]);
  }

  function adjust(key: keyof Tuning, value: number) {
    cancelPlayback();
    const next = { ...tuning, [key]: value };
    setPreset("Custom");
    setTuning(next);
    field.current?.tune(next);
  }

  function reset() {
    cancelPlayback();
    replaySource.current = fixture(1);
    setIds(start);
    setFixtureValue(String(startingCount));
    setRenderer("metaballs");
    setTheme("light");
    setAppearance(defaultMaterial);
    setReduced(false);
    setPreset(defaultPreset);
    setTuning(presets[defaultPreset]);
    field.current?.reset(start, presets[defaultPreset]);
  }

  return (
    <main className="laboratory mx-auto" data-theme={theme}>
      <header className="masthead flex items-center justify-between">
        <div className="brand flex items-center">
          <Mark />
          <span>SlotSync</span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-x-3">
          <Link href="/identity" className="theme-button">
            Identity study
          </Link>
          <Link href="/interactions" prefetch={false} className="theme-button">
            Interactions
          </Link>
          <button
            className="theme-button"
            type="button"
            aria-pressed={theme === "dark"}
            onClick={() => {
              cancelPlayback();
              const next = theme === "light" ? "dark" : "light";
              setTheme(next);
              field.current?.setAppearance(appearance, next);
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" width="17" height="17">
              <circle
                cx="10"
                cy="10"
                r="6.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
              />
              <path d="M10 3.5a6.5 6.5 0 0 1 0 13Z" fill="currentColor" />
            </svg>
            Dark mode
          </button>
          <Link href="/home" prefetch={false} className="theme-button">
            Home prototype
          </Link>
        </div>
      </header>

      <section aria-labelledby="field-title" className="intro">
        <p className="section-label">
          <span className="label-dot" aria-hidden="true" /> Common Ground
          Laboratory
        </p>
        <h1 id="field-title">Magnetic Field</h1>
        <p>
          Change the selection to see how independent forms join and separate.
        </p>
      </section>

      <div className="workbench">
        <section className="instrument" aria-label="Magnetic Field comparison">
          <div className="instrument-bar">
            <fieldset className="segmented">
              <legend>Renderer</legend>
              <div className="segments">
                <label>
                  <input
                    type="radio"
                    name="renderer"
                    checked={renderer === "metaballs"}
                    onChange={() => chooseRenderer("metaballs")}
                  />
                  <span>
                    <b>A</b> SVG metaballs
                  </span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="renderer"
                    checked={renderer === "contour"}
                    onChange={() => chooseRenderer("contour")}
                  />
                  <span>
                    <b>B</b> Procedural contours
                  </span>
                </label>
              </div>
            </fieldset>
            <div className="fixture-control">
              <label htmlFor={id + "-material"}>Material</label>
              <select
                id={id + "-material"}
                value={appearance.material}
                onChange={(event) =>
                  chooseMaterial({
                    ...appearance,
                    material: event.target.value as Material,
                  })
                }
              >
                {(Object.keys(materialNames) as Material[]).map((material) => (
                  <option key={material} value={material}>
                    {materialNames[material]}
                  </option>
                ))}
              </select>
            </div>
            <div className="fixture-control">
              <label htmlFor={id + "-fixture"}>Fixture</label>
              <select
                id={id + "-fixture"}
                value={fixtureValue}
                onChange={(event) =>
                  select(
                    fixture(Number(event.target.value)),
                    event.target.value,
                  )
                }
              >
                {fixtureValue === "custom" && (
                  <option value="custom">Custom selection</option>
                )}
                {fixtureCounts.map((count) => (
                  <option key={count} value={count}>
                    {count === 1 ? "1 participant" : count + " participants"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <figure className="field-figure">
            <div className="figure-top">
              <span>Selection preview</span>
              <span role="status">
                {playback === "playing"
                  ? "Replay · preview playback"
                  : playback === "reduced"
                    ? "Replay · reduced motion"
                    : playback === "offscreen"
                      ? "Replay needs a visible preview"
                      : ""}
              </span>
            </div>
            <FieldStage stageRef={stage} />
            {ids.length === 0 && playback !== "playing" && (
              <p className="empty-hint">Select a participant to start.</p>
            )}
            <figcaption>
              Selection only. Availability is not evaluated here.
            </figcaption>
          </figure>

          <div className="instrument-foot">
            <fieldset className="segmented">
              <legend>Response</legend>
              <div className="segments">
                {(Object.keys(presets) as Preset[]).map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      name="preset"
                      checked={preset === option}
                      onChange={() => choosePreset(option)}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="segmented">
              <legend>Motion</legend>
              <div className="segments">
                <label>
                  <input
                    type="radio"
                    name="motion"
                    checked={!reduced}
                    onChange={() => {
                      cancelPlayback();
                      setReduced(false);
                      field.current?.motion(false);
                    }}
                  />
                  <span>System</span>
                </label>
                <label>
                  <input
                    type="radio"
                    name="motion"
                    checked={reduced}
                    onChange={() => {
                      cancelPlayback();
                      setReduced(true);
                      field.current?.motion(true);
                    }}
                  />
                  <span>Reduced</span>
                </label>
              </div>
            </fieldset>
            <div className="actions">
              <button
                type="button"
                className="replay"
                onClick={() =>
                  setPlayback(
                    field.current?.replay(replaySource.current) ?? "idle",
                  )
                }
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  width="18"
                  height="18"
                >
                  <path
                    d="M4 9a6 6 0 1 1 1.7 5.5M4 4v5h5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Replay
              </button>
              <button type="button" className="reset" onClick={reset}>
                Reset
              </button>
            </div>
          </div>
        </section>

        <aside className="roster" aria-label="Participants">
          <header className="roster-heading">
            <h2>Participants</h2>
            <output aria-live="polite" aria-atomic="true">
              {ids.length} selected
            </output>
          </header>
          <p className="roster-caption">Synthetic roster</p>
          <fieldset className="roster-grid">
            <legend className="sr-only">Select participants</legend>
            {participants.map(({ id: participant, name }) => (
              <label key={participant} className="person">
                <input
                  type="checkbox"
                  checked={ids.includes(participant)}
                  onChange={() => select(toggle(ids, participant), "custom")}
                />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
          <div className="selected">
            <h3>Current selection</h3>
            {ids.length === 0 ? (
              <p>No participants selected.</p>
            ) : (
              <ul aria-label="Selected names">
                {participants
                  .filter(({ id: participant }) => ids.includes(participant))
                  .map(({ id: participant, name }) => (
                    <li key={participant}>{name}</li>
                  ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <MaterialTuning
        settings={appearance}
        theme={theme}
        change={chooseMaterial}
      />

      <details
        className="tuning"
        onPointerDown={cancelPlayback}
        onKeyDown={(event) => {
          if (event.key !== "Tab") cancelPlayback();
        }}
      >
        <summary>
          <span>Advanced tuning</span>
          <span className="tuning-state">{preset}</span>
        </summary>
        <div className="tuning-grid">
          {tuningControls.map(({ key, label, min, max, step }) => (
            <label key={key} className="tuning-control">
              <span>{label}</span>
              <output>{displayValue(key, tuning[key])}</output>
              <input
                type="range"
                aria-label={label}
                aria-valuetext={displayValue(key, tuning[key])}
                min={min}
                max={max}
                step={step}
                value={tuning[key]}
                onChange={(event) => adjust(key, event.target.valueAsNumber)}
              />
            </label>
          ))}
        </div>
      </details>
    </main>
  );
}
