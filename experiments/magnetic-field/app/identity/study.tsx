"use client";

import Link from "next/link";
import { SoftJoin } from "./soft-join";
import { useState, type CSSProperties } from "react";
import {
  AlignmentStudy,
  Filaments,
  LobeFamily,
  OverlayStudy,
  Stamp,
  type Ink,
  type Mark,
} from "./graphics";

const pairings = [
  {
    key: "fraunces",
    display: "Fraunces",
    ui: "Manrope",
    weight: 850,
    optical: 78,
    min: 9,
    max: 144,
  },
  {
    key: "bodoni",
    display: "Bodoni Moda",
    ui: "Archivo",
    weight: 800,
    optical: 42,
    min: 6,
    max: 96,
  },
  {
    key: "abril",
    display: "Abril Fatface",
    ui: "Anybody",
    weight: 400,
    optical: 0,
    min: 0,
    max: 0,
  },
] as const;
type Pairing = (typeof pairings)[number];

const concepts = [
  {
    key: "bridge",
    name: "Bridge",
    note: "A two-lobe silhouette with a single point of contact.",
  },
  {
    key: "aperture",
    name: "Aperture",
    note: "Opposing forms frame an open channel.",
  },
  {
    key: "pinch",
    name: "Counterform",
    note: "A circular opening anchors the three-lobe mark.",
  },
] as const satisfies readonly { key: Mark; name: string; note: string }[];

function Range({
  label,
  min,
  max,
  step = 1,
  value,
  change,
  text = String(value),
}: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  change: (value: number) => void;
  text?: string;
}) {
  return (
    <label className="identity-range">
      <span>{label}</span>
      <output>{text}</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        aria-valuetext={text}
        onChange={(event) => change(event.target.valueAsNumber)}
      />
    </label>
  );
}

export function IdentityStudy() {
  const [dark, setDark] = useState(false);
  const [pair, setPair] = useState<Pairing>(pairings[0]);
  const [weight, setWeight] = useState<number>(pairings[0].weight);
  const [optical, setOptical] = useState<number>(pairings[0].optical);
  const [tracking, setTracking] = useState(-3);
  const [width, setWidth] = useState(100);
  const [lower, setLower] = useState(false);
  const [duration, setDuration] = useState(false);
  const [ink, setInk] = useState<Ink>("colour");

  function choosePair(next: Pairing) {
    setPair(next);
    setWeight(next.weight);
    setOptical(next.optical);
    setWidth(100);
  }

  return (
    <main className="identity" data-theme={dark ? "dark" : "light"}>
      <div className="identity-wrap">
        <header className="identity-mast">
          <Link href="/" prefetch={false}>
            <Stamp mark="bridge" ink="mono" size={31} />{" "}
            <span>Magnetic Field</span>
          </Link>
          <button
            type="button"
            aria-pressed={dark}
            onClick={() => setDark(!dark)}
          >
            ◐ <span>Dark mode</span>
          </button>
        </header>

        <section className="identity-intro" aria-labelledby="identity-title">
          <p className="id-label">SlotSync · Common Ground</p>
          <h1 id="identity-title">Identity study</h1>
        </section>

        <section className="identity-section" aria-labelledby="type-heading">
          <div className="identity-section-head">
            <h2 id="type-heading">Typography</h2>
            <label className="identity-choice">
              <span>Pairing</span>
              <select
                value={pair.key}
                onChange={(event) =>
                  choosePair(
                    pairings.find(
                      (candidate) => candidate.key === event.target.value,
                    )!,
                  )
                }
              >
                {pairings.map((candidate) => (
                  <option key={candidate.key} value={candidate.key}>
                    {candidate.display} / {candidate.ui}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div
            className="type-workpiece"
            data-pair={pair.key}
            style={
              {
                "--weight": weight,
                "--optical": optical,
                "--tracking": tracking / 100 + "em",
                "--type-width": width + "%",
              } as CSSProperties
            }
          >
            <div className="type-main">
              <div className="type-name-row">
                <p className="type-word" data-testid="type-word">
                  {lower ? "slotsync" : "SlotSync"}
                </p>
                <button
                  type="button"
                  className="case-control"
                  aria-pressed={lower}
                  onClick={() => setLower(!lower)}
                >
                  Lowercase
                </button>
              </div>
              <div className="nav-specimen" aria-label="Navigation specimen">
                <span>Home</span>
                <span>Timetable</span>
                <span className="active">Find a Slot</span>
                <span>People</span>
              </div>
              <div className="type-heading">
                <h3>Find a Slot</h3>
                <p>Select people to compare schedules.</p>
                <span className="control-specimen">Choose participants</span>
              </div>
            </div>
            <div className="type-detail" data-testid="ui-specimen">
              <div className="type-time">
                <div className="time-heading">
                  <p className="id-label">Free Right Now</p>
                  <button
                    className="case-control"
                    type="button"
                    aria-pressed={duration}
                    onClick={() => setDuration(!duration)}
                  >
                    Duration view
                  </button>
                </div>
                <p className="type-numbers" data-testid="clock-specimen">
                  {duration ? (
                    <>
                      120 <span className="time-unit">minutes free</span>
                    </>
                  ) : (
                    "12:00–14:00"
                  )}
                </p>
                <p>{duration ? "12:00–14:00" : "120 minutes free"}</p>
              </div>
              <div className="type-agenda">
                <h3>Your timetable</h3>
                <dl>
                  <div>
                    <dt>Data Structures</dt>
                    <dd>Room B-204</dd>
                  </div>
                  <div>
                    <dt>Interaction Design</dt>
                    <dd>Studio 2</dd>
                  </div>
                </dl>
                <p>Aditi Rao · Arjun Mehta · Diya Sen</p>
                <p className="type-empty">No participants selected.</p>
              </div>
            </div>
          </div>
          <details className="identity-adjust">
            <summary>Type adjustments</summary>
            <div className="identity-sliders">
              {pair.key !== "abril" && (
                <Range
                  label="Display weight"
                  min={pair.key === "bodoni" ? 400 : 100}
                  max={900}
                  step={50}
                  value={weight}
                  change={setWeight}
                />
              )}
              {pair.max > 0 && (
                <Range
                  label="Optical size"
                  min={pair.min}
                  max={pair.max}
                  value={optical}
                  change={setOptical}
                />
              )}
              <Range
                label="Letter spacing"
                min={-8}
                max={6}
                value={tracking}
                change={setTracking}
                text={tracking + "% of an em"}
              />
              {pair.key !== "fraunces" && (
                <Range
                  label="Interface width"
                  min={75}
                  max={125}
                  step={5}
                  value={width}
                  change={setWidth}
                  text={width + "%"}
                />
              )}
            </div>
          </details>
        </section>

        <section
          className="identity-section"
          aria-labelledby="wordmark-heading"
        >
          <div className="identity-section-head">
            <h2 id="wordmark-heading">Wordmarks</h2>
          </div>
          <div className="identity-triptych wordmark-studies">
            <figure>
              <div className="wordmark-art interlock">
                <span>
                  Slot
                  <span className="join-dot" aria-hidden="true" />
                  Sync
                </span>
              </div>
              <figcaption>
                <strong>Interlock</strong>
                <span>
                  A sculptural mixed-case line, with a small overlap at the
                  join.
                </span>
              </figcaption>
            </figure>
            <figure>
              <div className="wordmark-art time-cut" aria-label="SlotSync">
                <span>Slot</span>
                <span>Sync</span>
              </div>
              <figcaption>
                <strong>Time Cut</strong>
                <span>Two lines share a vertical registration mark.</span>
              </figcaption>
            </figure>
            <figure>
              <SoftJoin className="wordmark-art soft-join" />
              <figcaption>
                <strong>Soft Join</strong>
                <span>
                  A lowercase silhouette with a shallow liquid underline.
                </span>
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="identity-section" aria-labelledby="symbol-heading">
          <div className="identity-section-head">
            <h2 id="symbol-heading">Symbols</h2>
            <button
              className="case-control"
              type="button"
              aria-pressed={ink === "mono"}
              onClick={() => setInk(ink === "mono" ? "colour" : "mono")}
            >
              Monochrome
            </button>
          </div>
          <div className="identity-triptych">
            {concepts.map(({ key, name, note }) => (
              <figure key={key}>
                <div className="mark-art">
                  <Stamp mark={key} ink={ink} size={110} label={name} />
                  <div className="mark-scale" aria-label="Small-size specimens">
                    <div>
                      <Stamp
                        mark={key}
                        ink={ink}
                        size={16}
                        label={name + " at 16 pixels"}
                      />
                      <span>16</span>
                    </div>
                    <div>
                      <Stamp
                        mark={key}
                        ink={ink}
                        size={24}
                        label={name + " at 24 pixels"}
                      />
                      <span>24</span>
                    </div>
                  </div>
                </div>
                <figcaption>
                  <strong>{name}</strong>
                  <span>{note}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          <LobeFamily />
        </section>

        <section
          className="identity-section identity-graphics"
          aria-labelledby="graphic-heading"
        >
          <div className="identity-section-head">
            <h2 id="graphic-heading">Graphic studies</h2>
          </div>
          <div className="identity-triptych">
            <figure>
              <OverlayStudy />
              <figcaption>
                <strong>Add your timetable</strong>
                <span>Translucent forms for an onboarding illustration.</span>
              </figcaption>
            </figure>
            <figure>
              <Filaments />
              <figcaption>
                <strong>Start with a person</strong>
                <span>Two sets of radial filaments for an empty state.</span>
              </figcaption>
            </figure>
            <figure>
              <AlignmentStudy />
              <figcaption>
                <strong>Alignment</strong>
                <span>An abstract geometry study for a timetable heading.</span>
              </figcaption>
            </figure>
          </div>
        </section>
      </div>
    </main>
  );
}
