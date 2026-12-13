# Demo layout polish — report

Developer 2, 2026-12-13. Branch `feature/demo-layout-polish`, based on `origin/feature/frontend` (`de169db`). Not merged.

## New structure of the Demo page

| Area | Content |
|---|---|
| Header (Demo only) | SMART ENERGY, page name, Live API / Mock badge, UK/EN, burger. The burger holds every route, settings and a one-line guide |
| Left panel (collapsible) | object selector, scenarios, run controls, equipment list, mock controls (mock only) |
| Center | object name, virtual time, state, latest open alert and journal counter, 3D/2D viewer, five key figures, telemetry with a category select |
| Right panel (collapsible) | autonomy, recommended plan, strategy comparison, Isolation Forest, service availability |

"Презентація / Presentation" hides both panels; pressing it again restores them. Collapsing only hides content, nothing is unmounted.

## Moved, shortened, removed

- Object selector and service availability → side panels. Five metric cards → one strip under the twin.
- Equipment buttons under the model → left panel, on the same selection state as the model.
- **Event journal card removed.** Alerts stay visible through the alert line, the counter linking to `/events`, the state badge and the toasts. Acknowledging is done on the Events page.
- Telemetry tabs → a select. Stop moved from "More controls" next to Start/Pause.
- Full plan, virtual execution, comparison table and per-subsystem forecast → dialogs. Confirmation stays in the panel with its "journal only" warning.

## Fixed on the way

After a run was stopped and another object selected, the Isolation Forest panel showed the previous object's score as current. It now shows it only for the object of the run.

## Changed files

- `pages/demo/`: `DemoPage`, `DemoPanels`, `ScenarioControl`; new `SidePanel`, `EquipmentList`, `equipment.ts` (+ test).
- `app/AppLayout.tsx` (header variant for `/demo` only), `components/AnomalyPanel.tsx` (optional `active`, `compact`; Analytics is unaffected).
- `styles/demo.css`, `styles/layout.css`, `i18n/en.ts`, `i18n/uk.ts`, `App.test.tsx`.
- Not touched: backend, contracts, other pages, everything in `components/scene/`.

## Test results

`typecheck`, `lint`, `build` pass; `npm test` 210/210 (was 204). One test changed because the journal card is gone; new tests cover collapsing, the burger menu, the stale ML score and the equipment list against the GLB files.

## Browser check

Headless Chrome, real backend `origin/feature/backend` `3696754` with its trained model, driven by a Playwright script.

- All three buildings (web and lite GLB loaded), start / pause / resume / stop / reset, speed, all telemetry categories, plan, comparison, virtual execution, confirmation, live ML score, 2D/3D, Web/Lite, EN/UK, menu routes, Escape and focus, settings.
- Selection works both ways: list → model and click on the model → list.
- Collapsing: same canvas element, no GLB reload, no repeated plan or comparison request, results and selection kept.
- No horizontal overflow at 1920×1080, 1600×900, 1366×768, 1100×800, 820×900, 390×844. The five figures are above the fold from 1100 px width up, when no equipment is selected.
- Console: only 409 responses of `forecast` / `runtime-state` in the second after a reset, before the status poll catches up.

Screenshots: `docs/media/demo-layout-{both-panels,no-left,no-right,presentation,running,plan}.png`.

## Page scrolling (follow-up, same day)

The side panels had `position: sticky`, `max-height` and their own scrollbar. Now they are part of the page: one page scrollbar, and the Demo header scrolls away with it (other pages keep the sticky header).

Checked at 1920x1080, 1366x768, 1100x800, 820x900, 430x932, 390x844 and 360x800 with a running scenario, a plan, a comparison and a selected part, in seven panel/view/language states: no nested scroller, no horizontal overflow, no clipped or overlapping content. Mouse wheel over each column and finger swipes (also over the 3D model) scroll the page. Screenshot: `media/demo-layout-page-scroll.png`.

The page is now as tall as its longest column (about 1500 px on desktop with a plan shown, about 3900 px on a phone). A collapsed panel is reopened from the button at the top of the page.

## Known limitations

- **No 3D handoff yet** (`feature/demo-3d-polish` was not on origin). `equipment.ts` lists the GLB groups itself, with emoji icons and status colours. Developer 1's colour registry should replace it.
- `demo.css` hides the viewer's own equipment list and rotation hint and compacts its details box, through the classes `viewer3d__parts`, `viewer3d__details`, `viewer3d > p.muted.small`. Renaming them in the 3D work breaks this silently; a prop on the viewer would be cleaner.
- In 2D the equipment list switches the chart but highlights nothing on the picture.
- With equipment selected at 1920×1080, telemetry starts below the fold.
- Below 820 px the panels stack (no drawers), so the twin is below the controls.
- At 1366×768 with both panels open the model is small (about 440 px wide); presentation view doubles it.
- Panel state is not remembered across reloads. Not checked on touch devices, Safari or Firefox.

## For the final merge

- Merge with `feature/demo-3d-polish` should be conflict-free in `components/scene/`; check the three class names above, and `i18n/*.ts` (both branches add keys).
- To show a live ML score, the backend must be started with `data/ml/model/` present.
