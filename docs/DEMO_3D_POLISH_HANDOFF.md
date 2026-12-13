# Demo 3D polish — handoff to Developer 2

2026-12-13 · branch `feature/demo-3d-polish` (from `origin/feature/frontend` `de169db`) · backend checked: `feature/backend` `3696754`

The selected piece of equipment now has its own stable colour. The same colour is used on the 3D model, on its card, on the list chip, on the info plaque and on the 2D link marker. The colour shows **which** system is selected, never **how** it is doing: status (Normal / Warning / Critical / Offline / Unavailable) stays a separate badge or text from the backend.

`DemoPage.tsx`, `DemoPanels.tsx`, the side panels and global styles were **not** touched. The viewer's props are unchanged, so your current page works as is.

## Changed files

| File | Change |
|---|---|
| `frontend/src/components/scene/equipment.ts` | **new**: colour registry and id mappings (the only place the colours live) |
| `frontend/src/components/scene/EquipmentIcon.tsx` | **new**: one small line icon per equipment, drawn in `currentColor` |
| `frontend/src/components/scene/componentSelection.ts` | repaints only the groups whose tint changed, one clone per shared material, fade-in amount |
| `frontend/src/components/scene/viewer.ts` | 200 ms tint fade-in (skipped under `prefers-reduced-motion`), cancelled on swap / dispose |
| `frontend/src/components/scene/InfrastructureViewer3D.tsx` | one active equipment derived from both selection props; accent highlight; plaque in both 3D and 2D |
| `frontend/src/components/scene/InfrastructureDetails.tsx` | redesigned plaque: name, main value, short activity, one extra reading, status badge |
| `frontend/src/components/scene/infrastructureBindings.ts` | `plaqueOf()`: what the plaque shows; no configured values before a run |
| `frontend/src/components/scene/InfraCards.tsx` | icon + accent, active card filled with the accent, "Waiting for start" before a run |
| `frontend/src/components/scene/EnergyFlows.tsx` | picked link marker in the equipment colour (the line keeps its state colour) |
| `frontend/src/styles/viewer3d.css` | local styles only (`--eq`, `--eq-bg`, `.eq-plaque`, `.eq-chip`) |
| `frontend/src/i18n/en.ts`, `uk.ts` | `workspace.viewer`: `waiting`, `pick`, `generating`, `notGenerating`, `status.offline`, `component.grid`; shorter `noData`, `status.unavailable`; removed the unused `configured` |
| tests | `InfrastructureViewer3D.test.tsx`, `model3d.test.ts` |
| docs | this file, `3D_INTEGRATION_REPORT.md` (colours section), `media/demo-*.jpg` |

## Colour registry: how to import it

```ts
import { EQUIPMENT_TONES, equipmentStyle, equipmentLabelKey, EQUIPMENT_OF_INFRA, infraOf, componentOfEquipment, type EquipmentId } from "../../components/scene/equipment";
import EquipmentIcon from "../../components/scene/EquipmentIcon";
```

`equipment.ts` imports neither three.js nor React, so it is safe to use in the main bundle. `EquipmentIcon` is a tiny SVG component.

| `EquipmentId` | accent | background | card (`InfraId`) |
|---|---|---|---|
| `solar_panels` | `#A098FD` | `#EFEDFF` | `solar` |
| `generator` | `#D6A43E` | `#FFF2D5` | `generator` |
| `battery_room` | `#249D7D` | `#D8FFF3` | `battery` |
| `water_tank` | `#5689CE` | `#E3EEFF` | `water` |
| `hvac` (heating) | `#CE8465` | `#FCE9DF` | `heat` |
| `grid` | `#64748B` | `#EDF0F5` | `grid` (no 3D group) |
| `pump_unit` | `#36A5B5` | `#E0F5F7` | — |
| `elevator_core` | `#8B79B8` | `#F0EBFA` | — |
| `communication_unit` | `#477C8E` | `#E5F0F3` | — |
| `medical_technical_unit` | `#C9708A` | `#FCE8EE` | — |
| `service_core` | `#8A8172` | `#F3F0EA` | — |

Do not copy the hex values. Use `equipmentStyle(id)`, which sets `--eq` and `--eq-bg` on an element, then in your CSS write `border-color: var(--eq); background: var(--eq-bg)`. Keep the accent off body text: `#A098FD` and similar colours are too light for text on white. Use them for borders, icons and fills.

Name of an item: `t(equipmentLabelKey(id))` (typed key, EN + UK exist for all 11).

## Controlled selection

There is **one** selection state, owned by `DemoPage` (`picked` → `selection`). The viewer does not keep a selection of its own. Current props of `InfrastructureViewer3D` (unchanged):

```ts
selected: ComponentId | null;            // model part chosen on the model or in a list
onSelect: (id: ComponentId | null) => void;  // null clears everything
pickedNode: InfraId | null;              // card chosen last
onNode: (id: InfraId, chart: ChartGroup) => void;
```

How the viewer reads them: **the active equipment is `pickedNode`'s when it is set, otherwise `selected`**. This works because `DemoPage`'s `onComponent` clears `node`, so a non-null node always means a card was picked last. Clicking the active card or chip again calls `onSelect(null)`.

### Left panel list (your side)

The equipment list in your left panel needs **no new props**. Inside `DemoPage` it can reuse the logic of the two handlers already passed to `SceneCard` (`onComponent`, `onNode`; they are inline today, so lift them into named functions). `nodes` is the `infrastructureNodes(...)` result that `SceneCard` computes:

```tsx
// item is an EquipmentId
const active: EquipmentId | null = selection.node ? EQUIPMENT_OF_INFRA[selection.node] : selection.component;
const pick = (id: EquipmentId) => {
  if (id === active) return onComponent(null);                 // toggle off
  const component = componentOfEquipment(id);
  if (component) onComponent(component);                       // 3D part (chart follows COMPONENT_CHART)
  else onNode("grid", nodes.find((n) => n.id === "grid")?.chart ?? "supply"); // grid has no 3D group
};
<button style={equipmentStyle(id)} aria-pressed={active === id} onClick={() => pick(id)}>
  <EquipmentIcon id={id} /> {t(equipmentLabelKey(id))}
</button>
```

Data for the list: the parts present in the loaded model are the viewer's chips (school: solar, generator, battery, water, HVAC, communications, service block; residential adds pump and elevator; hospital adds the medical unit). If you want the same list, use `COMPONENT_IDS` from `modelRegistry.ts`, plus `"grid"`. For readings and status, use `infrastructureNodes(...)` (already computed in `SceneCard`). For parts without a card, use `componentInfo(...)` from `infrastructureBindings.ts`.

### Optional cleanup (needs your edit in `DemoPage.tsx`, agree first)

Replace `{ node, component }` with a single `equipment: EquipmentId | null` and the derived props `selected = componentOfEquipment(equipment)` and `pickedNode = infraOf(equipment)`. The viewer works unchanged with that. I did **not** make this change, because the file is yours.

### Things that still reset the selection (existing `DemoPage` behaviour, not changed)

Changing the object, or starting / stopping a run, changes `scope` and clears the selection. Resizing, 3D/2D and Web/Lite keep it, and the camera is not reset on resize.

## Plaque content

| Equipment | Main | Activity | Extra |
|---|---|---|---|
| Battery | charge % | Charging / Discharging | temperature |
| Solar | kW | Generating / No generation | — |
| Generator | kW (else fuel) | Running / Stopped | fuel |
| Water | litres | — | capacity |
| Pump, elevator | — | Running / Stopped | — |
| Grid, heating | card reading | — | — |
| HVAC*, communications, medical, service | "No data." | — | — |

\*HVAC shows the heating card's reading when the object has a heat resource.

Before a run, every describable part says "Waiting for start." (configured levels are **not** shown as readings, either on the plaque or on the cards). The status badge comes only from the backend and is hidden when there is nothing to show.

## Checks (2026-12-13)

- `tsc -b` OK, `oxlint` clean, **219/219** tests (was 204), `npm run build` OK. The viewer chunk is 642.5 kB (160.5 kB gzip), up from 641 kB.
- Browser checks with the real backend (`feature/backend` `3696754`, `prolonged-outage` on `school-a1`):
  - Clicking on the 3D model selects the generator: model, card, chip and plaque all turn amber.
  - Live telemetry appears on the plaques: battery 85.9 % with temperature 20.1 °C and "Discharging"; generator 16.2 kW and "Running"; water 4 664 L; grid "Offline" badge.
  - 7 chips and 6 cards were clicked in sequence (13 selections). Plaque, chip and card colours matched every time, and the active card toggles off.
  - WebGL geometries stayed at 38 → 38. No console errors.
- Lite / Web swap keeps the selection (geometries 35 / 38). Shrinking the container from 657 px to 520 px keeps the selection and the camera. In 2D the plaque and the link marker keep the colour.
- On residential and hospital, every chip was selected; the plaque colour equals the chip colour and the chip is pressed. The UI is checked in EN and UK.
- Unit tests cover the following:
  - ten alternating selections create and dispose exactly ten clones and leave the shared material untouched;
  - meshes that share a material share one clone;
  - an unchanged tint is not rebuilt;
  - the fade amount works.

Screenshots: `media/demo-3d-solar-selected.jpg`, `media/demo-2d-water-selected.jpg`, `media/demo-3d-hospital-battery-en.jpg`.

## Limitations

- The 2D view is a raster image: only the plaque, the card and the link marker take the colour, and the picture itself is not highlighted.
- Some parts are close to their accent colour already (the yellow generator, the green battery cabinet on the hospital), so the tint is subtle there; the plaque carries the colour.
- The grid has no geometry in the models, so selecting it highlights nothing in 3D.
- Communications, the medical unit and the service block have no backend data ("No data.").
- With a window about 1440 px wide, the current Demo layout makes the centre column narrower than 40 rem, so the cards move into a grid under the model; at about 1570 px they sit beside it. Collapsing your side panels gives the viewer back that width, and it follows through `ResizeObserver`.
- Not checked: Safari, Firefox, touch devices. FPS was not measured.
