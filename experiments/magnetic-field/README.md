# Magnetic Field laboratory

The SlotSync laboratory compares two native SVG renderers using the same
synthetic roster, motion state and selectable materials. The field represents
who is selected. Selection updates immediately and independently of the preview.

## Run on Windows

From PowerShell with Node 26 and npm installed:

```powershell
Set-Location 'D:\Projects\SlotSync\experiments\magnetic-field'
$env:npm_config_cache = 'D:\Projects\.cache\npm'
npm.cmd ci --prefer-offline
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm.cmd run dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

Open [the laboratory](http://127.0.0.1:3012/). The dev and production preview
scripts bind to loopback. For the production preview, run `npm.cmd run build`
and then `npm.cmd run start`.

## Compare the renderers

1. Load the one-participant fixture, select Arjun, and watch the second form
   enter, stretch, bridge and settle. Deselect Arjun and reverse the removal
   before the field settles.
2. Switch between A and B and use **Replay** to play the same previous-to-current
   transition. Playback is marked in the preview. Selection and names stay
   committed throughout. Changing a control or participant ends replay.
3. Common Ground is the default. Switch to Sculptural or Magnetic to try the original trajectories, then load 10 and 20 participants. The
   synthetic roster uses unique IDs. Up to six persistent lobes and eight total
   lobes represent the selection at any given animation frame.
4. Try dark mode and **Reduced**. **System** follows the device preference, and
   the explicit reduced mode always uses still geometry. **Reset** restores the
   initial three names and control values. Open advanced tuning to edit the
   spring, bridge, pointer and silhouette controls. The entry, exit and stretch multipliers are independent. Set all three to 1.00× to compare the original trajectories at the same spring settings.

The reference specimen uses two 60-unit lobes in the same 600 × 330 viewBox.
The midpoint raster test checks the maximum connected gap, settled area and the
effect of changing the SVG blur and alpha threshold.

## Owner-approved Common Ground

Reset restores SVG metaballs (A), Translucent Overlap, Translucent layers,
and 85% layer opacity.

| Setting             | Value |
| ------------------- | ----: |
| Stiffness           |   130 |
| Damping             |    14 |
| Mass                |  1.65 |
| Attraction          |  0.80 |
| Convergence speed   |  0.70 |
| Bridge threshold    |  0.42 |
| Cursor response     |    3% |
| Entry distance      | 1.55× |
| Exit distance       | 1.65× |
| Directional stretch | 1.30× |
| Persistent lobes    |     6 |

The boundary guards cap actual travel near the viewport edges. Run
`npm.cmd run profile -- --approved` against the production-mode laboratory
for 2- and 20-participant samples on desktop and 4× throttled mobile-sized
Chromium.

## Time Canvas homepage

Open [the homepage prototype](http://127.0.0.1:3012/home). The desktop canvas
lays out timetable intervals and friends on a horizontal scale. The mobile
canvas uses a vertical scale with initials on the friend lanes and named
controls below. Both plot exact interval endpoints against the same domain.
**From now** clips the drawing to the remaining day. The source intervals and
their displayed endpoints retain their original times.

Expand **Prototype controls** below the homepage to review the ten scenarios
and change the fixed clock for Monday, 7 December 2026 in Asia/Kolkata. The
fixture model supplies authorized display facts and explicit coverage. At an
exclusive endpoint, the current Free claim ends. Busy evidence remains valid
within unconfirmed schedules. A failed refresh can show a labelled previous
window until its endpoint. Known revocation removes the friend's protected
details and preserves any selection as an unnamed unavailable participant
until explicitly removed.

**Find a Slot** opens the selection tray. The owner-approved Common Ground
controller remains responsible for the shape. Search preparation validates the
mock selection and duration. Timetable, People, group, profile and
notification panels are prototype previews with synthetic content.

- `app/home/fixtures.ts` contains the deterministic observation data and
  half-open display calculations. `app/home/canvas.tsx` renders the two axes.
- `app/home/prototype.tsx` owns theme, scenario, clock and selection.
  `app/home/panel.tsx` mounts and disposes the field with the participant tray.
- With the built preview running and `PLAYWRIGHT_BROWSERS_PATH` set, run
  `node verification/home-review.mjs` to capture both themes and layouts, save
  a short recording, and measure three cold-load and interaction samples per
  viewpoint. Results go to `test-results/home-review`.

## Identity study

Open [Identity study](http://127.0.0.1:3012/identity) from the lab header.
Compare the three pairings on the same interface specimen. Type adjustments
exposes weight, tracking, optical size and true width where each face supports
them. Wordmarks, symbols and the three graphic families are static. The symbol
specimens include colour, monochrome, dark theme and 16 px and 24 px views.

The six self-hosted Latin WOFF2 assets have pinned source URLs, SHA-256 hashes,
bytes, axes and numeral features in
[public/fonts/sources.json](public/fonts/sources.json). The upstream SIL Open
Font License 1.1 and copyright notice for each family sit beside its binary.
The supporting faces provide tabular digits in the time specimen. The Latin
subset covers the English specimens and their punctuation.

The owner selected **Fraunces** for display, **Manrope** for interface text,
**Soft Join** for the wordmark and **Three-lobed Counterform** for the symbol.
Soft Join retains its original lowercase artwork and Abril lettering as a
wordmark specimen only. The alternative identity studies remain available here.

## Fluid UI component study

Open [Interactions](http://127.0.0.1:3012/interactions). The desktop rail and
mobile bottom bar use the same four section links. Their moving indicator is
backed by a current-location marker and underline. Day / Week and List /
Calendar are radio groups. Friends / Groups / Requests use automatic-activation
tabs with Arrow keys, Home and End. Tab content is available as soon as the
selection changes.

Sort the timetable, expand its details and switch between days. In People,
try selecting and removing the same participant twice in quick succession.
The field uses the exact owner-approved Common Ground configuration above.
The names and count are updated from the selection; the field displays it.
In Find a Slot, choose a synthetic outcome and run an action. Its 360 ms
fixture timer supplies the result independently of visual transitions,
including during a retry. The sample time and action results are static or
synthetic fixtures. The study has no network operation, clipboard access,
persistence or availability calculations.

### Proposed motion conventions

| Use                   | Starting convention                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Feedback              | Text, selection and ARIA state update on input or the fixture result.                                                       |
| Press and state glyph | 110 ms CSS ease-out for the press; 110 ms opacity crossfade for the decorative glyph.                                       |
| Active indicators     | Shared-layout spring with stiffness 420, damping 37 and mass 0.75.                                                          |
| Moving list rows      | Position-only spring with stiffness 345, damping 37 and mass 0.85. Stable IDs keep the focused control attached to its row. |
| Organic reveal        | 260 ms CSS ellipse on the decorative timetable setup art only.                                                              |
| Magnetic Field        | Existing Common Ground tuning and native visibility-aware SVG scheduler.                                                    |

System reduced motion swaps active indicators immediately, skips position
transitions and decorative reveals, and renders the field as still geometry.
The study responds to preference changes while it is open. State announcements
and focus behaviour remain the same.

### Reference notes

| Reference                                                                                  | Inspected and adapted                                                                                                         |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| [Watermelon Continuous Tabs](https://ui.watermelon.sh/animated-components/continuous-tabs) | Public example page. A sliding indicator connects consecutive selections while panel access remains immediate.                |
| [Watermelon Save Toggle](https://ui.watermelon.sh/animated-components/save-toggle)         | Public example page. A stable control surface can show distinct operation phases. Fixture outcomes determine the result here. |
| [React Bits Gooey Nav](https://reactbits.dev/components/gooey-nav)                         | Public component page. Retained a moving organic edge and continuous active-state movement.                                   |
| [React Bits Carousel](https://reactbits.dev/components/carousel)                           | Public component page. Adapted continuity after deliberate input to persistent timetable rows.                                |
| [React Bits Spotlight Card](https://reactbits.dev/components/spotlight-card)               | Public component page. Localized the response to the pressed control.                                                         |
| [Motion FX Layout Shuffle](https://motion.dev/examples/react-fx-layout-shuffle)            | Public description. Gated demo and source. Timetable rows preserve their identity as their position changes.                  |
| [Motion Press and Hold](https://motion.dev/examples/js-press-hold)                         | Public example and source. The press is acknowledged as it happens; ordinary actions here activate with a tap or keypress.    |
| [Motion Card Stack](https://motion.dev/examples/js-card-stack)                             | Public description. Gated demo and source. The order changes through position transitions with deliberate hierarchy.          |
| [Motion Curtains](https://motion.dev/examples/react-curtains-clip-wipe)                    | Public description. Gated demo and source. One clipped art reveal accompanies the timetable setup disclosure.                 |

These are design references. Their component code, images and assets were
not incorporated.

### Motion dependency and measurement

The lab pins [Motion 15.0.1](https://www.npmjs.com/package/motion/v/15.0.1)
under the [MIT licence](https://github.com/motiondivision/motion/blob/main/LICENSE.md).
Its peer range accepts React and React DOM 19.3.1 in this Next.js 16.5.0 lab.
The dependency is imported by the interaction study. Shared layout gives
the moving elements a new target on each render. AnimatePresence handles
the decorative glyph crossfade. Motion values and gestures were evaluated;
native input events, CSS press feedback and the existing field controller
already cover those needs.

In the production lab build, the cold `/interactions` load transferred
206,225 encoded JavaScript bytes with Motion and 152,844 with the native
reference. That is an increase of 53,381 encoded bytes (52.1 KiB) and
143,707 decoded bytes (140.3 KiB). The standalone field route differed
by one encoded byte and had identical decoded size.

For an isolated transfer-size comparison, stop the preview, set
`$env:SLOTSYNC_NATIVE_REFERENCE = '1'`, build, and start the preview. With
`PLAYWRIGHT_BROWSERS_PATH` set as below, run
`node verification/interaction-review.mjs --reference`. Stop the preview,
clear the reference setting using `Remove-Item Env:SLOTSYNC_NATIVE_REFERENCE`,
rebuild normally and restart the preview. Run
`node verification/interaction-review.mjs` against it. The reference aliases
the study's Motion imports to immediate DOM equivalents. Both captures use
fresh Chromium contexts and report encoded and decoded JavaScript
from Resource Timing for the same routes. Both runs sample desktop and 4×
CPU-throttled mobile-sized Chromium. The regular run also saves screenshots
and a short interaction recording under `test-results/interactions-review`.

## Compare liquid materials

Keep the same fixture, preset and theme while switching **Material**.
**Monochrome** is the reference. **Translucent Overlap** composites stable
coral, periwinkle, sage, lavender and sand layers in participant ID order.
The **Material tuning** disclosure compares translucent layers with an
opaque substrate and adjusts layer opacity. **Chromatic Seams** partitions the field with weighted
cells and a shared curve warp. Start at 55% curvature. Look at both treatments
with Replay, rapid reversals and the 20-person fixture in both themes.

The selected renderer supplies the edge. SVG metaballs supplies a shared
alpha mask for both colour treatments. The contour renderer supplies its
existing closed path as the clip. Region partitioning uses the same lobe
positions and radii, with a fixed limit of eight transient lobes.

## Read the code

- `app/laboratory.tsx` owns committed selection and controls. The effect mounts
  the field controller and disposes it on unmount.
- `field/simulation.ts` maintains continuous positions, velocities and
  influence. `field/controller.ts` gates the single frame loop by visibility
  and motion preference and writes geometry outside React renders.
- `field/renderers.ts` draws ellipses into a bounded alpha filter for A.
  `field/contour.ts` samples the same moving forms and extracts closed
  SVG paths for B. The number of closed loops can change during a transition.
- `verification` contains cross-browser tests, a repeatable profiling script
  and a screenshot/video capture script. Outputs are written to the ignored
  `test-results` directory.

## Verify

Run each command and check its exit code before continuing.

```powershell
npm.cmd run lint
npm.cmd run format:check
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
$env:PLAYWRIGHT_BROWSERS_PATH = 'D:\Projects\.cache\ms-playwright'
npm.cmd exec -- playwright install chromium firefox webkit
npm.cmd run test:browser
```

With the production preview running, `npm.cmd run profile` runs ten warm
measured entry/exit pairs per fixture and renderer on desktop and a 4× CPU
throttled 390 px Chromium viewport. It also checks rapid input, rest and
pointer behaviour. Add `-- --quick` for a smoke run. The JSON report contains
the per-case samples and aggregate metrics. `node verification/capture.mjs`
recreates the screenshots and short browser recordings.

For material profiling, run `npm.cmd run profile -- --materials` with the
production lab running. It compares both overlap variants, Chromatic Seams
and Monochrome at 2 and 20 selections, with desktop and 4× throttled mobile
viewports. `node verification/capture-materials.mjs` captures equivalent
fixtures in both themes and records merge, reversal and separation.

## Common Ground V2

Open [Time score](http://127.0.0.1:3012/v2) or compare the original [/home](http://127.0.0.1:3012/home).
The shared shell keeps the fixture clock, selected people, theme and timetable revision in memory across navigation. Reloading starts a new demo session.

- **Home** aligns the desktop engraving with the current minute and the exclusive end of the personal free window. Mobile has a vertical scale. Expand Prototype controls to change coverage, readiness, access or the clock.
- **Timetable** opens a weekly score on desktop and a daily agenda on mobile. Add, edit or remove classes, resolve overlaps, and explicitly confirm the revision, including an empty timetable.
- **Find a Slot** loads the approved Magnetic Field when the selector opens. Try the default requester plus Aditi on Monday 7 December with a 30-minute minimum. Changing a request invalidates the displayed result. The result catalogue is deliberately finite.
- **People** includes exact username discovery (try Maya at `maya.iyer`), local request decisions, group selection and invitation preview (`studio-demo`).
- **Onboarding** opens from the profile initials or directly at [/v2/onboarding](http://127.0.0.1:3012/v2/onboarding). The mock account flow accepts a custom university and allows timetable setup later.

With the production-mode lab running and the installed Playwright browser path configured, run `node verification/v2-review.mjs` for desktop and mobile screenshots and three WebM recordings. Run `node verification/v2-review.mjs --profile` separately for three paired V1/V2 samples per viewport. The profile distinguishes first usable selection controls from the first rendered field and counts idle callbacks separately from the measurement sampler. Outputs are local to `test-results/v2-review`.
