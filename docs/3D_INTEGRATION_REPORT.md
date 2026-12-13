# 3D Integration Report

2026-12-13 · branch `feature/frontend` · backend checked: `32d437c` (`origin/feature/backend`)

## Models

From `SEAC_3D_Asset_Factory/deliverables/SEAC_FINAL_HANDOFF`, copied unchanged to `frontend/public/models/` with their three manifests. Served locally under Vite `BASE_URL`; no CDN, textures, decoders or HDRI. The `*_web_preview.png` renders are used for the 2D view, with the empty background cropped and made transparent, saved as `{school,residential,hospital}_preview.webp` (74–96 kB).

| Model | Web | Lite |
|---|---|---|
| school | 858 720 B, 21 490 tris | 404 220 B, 11 490 tris |
| residential | 704 436 B, 17 490 tris | 402 808 B, 10 846 tris |
| hospital | 700 604 B, 17 954 tris | 347 304 B, 9 500 tris |

## Dependencies

`three` ^0.187.0 (same revision the assets were checked with) and `@types/three`. No React Three Fiber. The viewer is a lazy chunk: 641 kB, 160 kB gzip.

## Object mapping

| Object id | Model |
|---|---|
| `school-a1` | school |
| `residential-osbb-a1` | residential |
| `hospital-a1` | hospital |

Other ids use their `category`; an object with neither shows only the cards and a "no image" note.

## Components and data

| Group | Data shown | Source |
|---|---|---|
| `solar_panels` | power | `solar_power_kw` |
| `generator` | running, power, fuel, capacity | runtime services, `generator_power_kw`, `fuel_remaining_l`, fuel resource, generator alerts |
| `battery_room` | charge, temperature, power, charging / discharging | `battery_soc_percent`, `battery_temperature_c`, `battery_power_kw` (>0 = discharge) |
| `water_tank` | water, capacity | `water_remaining_l`, water resource |
| `pump_unit` (residential) | running | runtime services |
| `elevator_core` (residential) | running | runtime services |
| `hvac`, `communication_unit`, `service_core`, `medical_technical_unit` | none: "no data" | not in the contract |

`building_main`, roof, windows, balconies, entrances and signage are not selectable. The list offers only groups present in the loaded file. Without a live run, storages show the configured level and say so; power readings are absent.

Colours: the selected part wears its own equipment colour (`components/scene/equipment.ts`), the same on the model, its card, the list chip, the info plaque and the 2D link marker. Amber / red tints on other parts = warning / critical from the backend, only during a live run; the plaque shows the status as a separate badge. Materials are cloned once per shared material before tinting and the originals restored; only the groups whose tint changed are repainted. A new highlight fades in over 200 ms (none under `prefers-reduced-motion`); no blinking. Details: `DEMO_3D_POLISH_HANDOFF.md`.

## Unified 2D / 3D view

Six cards (Water, Heating, Solar panels | Grid, Generator, Battery) surround the middle area in both views; switching changes only that area (3D canvas or still preview). One component (`InfraCards`) and one view model (`domain/infrastructure.ts`), fed by the queries the page already makes: object detail (resources, alerts), telemetry and runtime services. During a run, battery charge and water come from telemetry. A missing reading says "No live data". Below 44rem of card width the building goes first and the cards form a grid. A card selects its equipment (model highlight, plaque) and opens its telemetry chart. Before a run the cards and the plaque say "Waiting for start" instead of configured values.

The earlier flat scheme (`InfrastructureScene`), with its lit windows, was removed.

## 2D energy links

`EnergyFlows` draws an SVG over the 2D view: a curve from each piece of equipment to its card, over the soft colour ring and dot raster of the old scheme. Positions are per building, 0..1 of the preview (`components/scene/flows.ts`); the SVG is measured from the DOM on resize, and telemetry only changes classes.

| State of the card | Link |
|---|---|
| operating with a transfer | teal, moving pulses |
| warning | yellow (pulses if something is moving) |
| critical / offline | red, dashed, no pulses when offline |
| standby, no data, no transfer | grey, still |

Pulses run from the equipment to the card. They run the other way for the grid (supply towards the building) and for a charging battery. They stop while the simulation is paused or the view is off screen, and are removed under `prefers-reduced-motion`.

Heating points at the roof HVAC units and Grid at the facade: the models have no grid equipment. Below 40rem of card width the cards form a grid under the picture and only the coloured equipment dots remain, because lines would have to cross cards.

## Behaviour

- One WebGL context while the 3D view is shown; object or quality changes swap the model and dispose the previous one. Rendering on demand, pixel ratio capped at 2.
- Drag rotates (not below the ground), + / − and pinch zoom, the wheel zooms after a click on the model (otherwise the page scrolls), Reset view.
- Web by default; Lite by default when the browser reports ≤4 GB of memory. 3D/2D and Web/Lite are remembered.
- Fallback to 2D: no WebGL2, lost context, missing or broken GLB, file without `building_main`. The rest of the page keeps working.

Code: `frontend/src/components/scene/` (`InfrastructureViewer3D`, `viewer`, `modelRegistry`, `componentSelection`, `infrastructureBindings`, `cameraFit`, `InfrastructureDetails`).

## Screenshots

![School during a run](media/twin-3d-live.png)
![2D links during a grid outage](media/flows-2d-outage.png)
![2D links, hospital, test data](media/flows-2d-hospital-test-data.png)
![School, low fuel and stalled generator](media/3d-school-critical.png)

Residential and hospital below use **test data injected in the browser** (no backend config yet):

![Residential](media/3d-residential-test-data.png)
![Hospital](media/3d-hospital-test-data.png)

## Limitations

- Signs built into the geometry are in English.
- No floating markers or energy-flow animation in 3D.
- On phones the 2D view has equipment dots without connecting lines.
- The school has no `pump_unit` group, so a pump outage appears in alerts and services, not on the model.
