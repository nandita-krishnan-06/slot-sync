import {
  specimens,
  type MaterialSettings,
  type Theme,
} from "../field/materials";

export function MaterialTuning({
  settings,
  theme,
  change,
}: {
  settings: MaterialSettings;
  theme: Theme;
  change: (next: MaterialSettings) => void;
}) {
  const { material, opacity, compositing, curvature } = settings;
  return (
    <details className="tuning material-tuning">
      <summary>Material tuning</summary>
      <div className="material-options">
        {material === "overlap" && (
          <>
            <label className="fixture-control">
              <span>Compositing</span>
              <select
                value={compositing}
                onChange={(event) =>
                  change({
                    ...settings,
                    compositing:
                      event.target.value === "controlled"
                        ? "controlled"
                        : "translucent",
                  })
                }
              >
                <option value="translucent">Translucent layers</option>
                <option value="controlled">Opaque silhouette fill</option>
              </select>
            </label>
            <label className="tuning-control">
              <span>Layer opacity</span>
              <output>{Math.round(opacity * 100)}%</output>
              <input
                type="range"
                aria-label="Layer opacity"
                aria-valuetext={Math.round(opacity * 100) + "%"}
                min={0.3}
                max={0.85}
                step={0.01}
                value={opacity}
                onChange={(event) =>
                  change({ ...settings, opacity: event.target.valueAsNumber })
                }
              />
            </label>
          </>
        )}
        {material === "seams" && (
          <label className="tuning-control">
            <span>Seam curvature</span>
            <output>{Math.round(curvature * 100)}%</output>
            <input
              type="range"
              aria-label="Seam curvature"
              aria-valuetext={Math.round(curvature * 100) + "%"}
              min={0}
              max={1}
              step={0.05}
              value={curvature}
              onChange={(event) =>
                change({ ...settings, curvature: event.target.valueAsNumber })
              }
            />
          </label>
        )}
      </div>
      <ul className="palette-specimens" aria-label="Palette specimen">
        {specimens(theme, settings).map(({ name, color }) => (
          <li key={name}>
            <span
              className="palette-chip"
              style={{ background: color }}
              aria-hidden="true"
            />
            <span>
              {name}
              <small>{color}</small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
