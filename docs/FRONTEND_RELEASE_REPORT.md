# Frontend Release Report

2026-12-13 · `feature/frontend` (not merged into `main`) · backend `32d437c`, run from a scratch worktree

## Automated

| Check | Result |
|---|---|
| `npm run typecheck` | OK |
| `npm run lint` | clean |
| `npm test` | 204 / 204 (21 new: registry and shipped GLB node names, selection and material restore, camera fit, data bindings, GLB failure, context loss, no WebGL, model switching, 2D/Lite toggles) |
| `npm run build` | OK; Vite warns that the lazy viewer chunk is over 500 kB |

## Browser (Chromium via Playwright, production build, real HTTP backend)

| Check | Result |
|---|---|
| Six GLB files load | all HTTP 200 |
| Component highlight, then restore | picture changes, then is pixel-identical |
| Click selects, empty click clears, drag does not select | OK |
| Rotate, zoom, Reset view | OK (reset looks identical to the start view) |
| Wheel over the model scrolls the page | OK |
| 10 Web/Lite swaps | GPU geometries alternate 38 / 35, no growth |
| 10 2D/3D toggles; 10 fast object switches | one canvas; last choice wins |
| Broken GLB, 404 GLB (injected) | 2D with a notice; next object returns to 3D |
| Real telemetry and "no data" panels | OK |
| Warning / critical tint from backend state (battery low, generator stalled) | OK |
| 1920×1080, 1366×768, 390 px wide | no horizontal overflow |
| EN / UK | no untranslated keys seen |
| Four scenarios: start, pause, play, reset | OK |
| Forecast, plan (72 h: shed classrooms 12 kW and admin IT 4 kW), preview, confirm | OK; consumer states unchanged by confirmation |
| Strategy comparison | A 42.6 h, 80.2 kWh critical unserved; B and C beyond 72 h, 0 kWh |
| Isolation Forest panel, event journal, charts | OK |
| Console errors | none, apart from the injected 404 |

### Unified 2D / 3D view (added later the same day)

| Check | Result |
|---|---|
| Cards in 2D and 3D, three buildings, idle and during a run | identical text |
| Preview follows the object; `object-fit: contain`; no 3D controls in 2D | OK |
| Cards over the building area (1920, 1366, 430, 390, 360 px) | none; no horizontal overflow |
| 2D ↔ 3D during a run | same run id, simulation keeps advancing |
| Card click | opens the chart; does not select or deselect equipment |
| Missing preview (injected 404) | note shown, cards stay; next object shows its image |

### 2D energy links (added later the same day)

| Check | Result |
|---|---|
| Six links on each building at 1920, 1366, 1100, 768 px | no line over a card, no two lines crossing |
| Anchor positions after resize | unchanged relative to the picture |
| Grid outage, supplying battery and generator, grid supply, solar at noon, warning, critical | colours and directions match the cards (real backend) |
| Telemetry updates | SVG and running animations are not recreated |
| Pause / reduced motion | animation stops / none |
| Phones 360, 390, 430 px | cards in a grid, dots only, no horizontal overflow |
| Frame rate during a live run | 60 fps, worst frame 18 ms (one desktop, Chromium) |
| Cards in 2D and 3D | identical |

A charging battery did not occur in the runs checked; its reversed direction is covered by a unit test.

## Not verified

- Residential and hospital against real backend objects (none exist yet).
- Real touch devices, Safari, Firefox. Context loss and missing WebGL are covered by unit tests only.
- FPS of the 3D view: not measured.
