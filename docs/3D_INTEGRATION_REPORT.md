# 3D Integration Report

2026-12-13 · branch `feature/frontend` · backend checked: `32d437c` (`origin/feature/backend`)

## Models

From `SEAC_3D_Asset_Factory/deliverables/SEAC_FINAL_HANDOFF`, copied unchanged to `frontend/public/models/` with their three manifests. Served locally under Vite `BASE_URL`; no CDN, textures, decoders or HDRI. Preview PNGs were not copied: the 2D fallback is the existing scheme.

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

Other ids use their `category`; an object with neither shows the 2D scheme.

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

Colours: blue = selected by the user. Amber / red = warning / critical from the backend, only during a live run. Materials are cloned before tinting and the originals restored. No blinking or animation.

## Behaviour

- One WebGL context while the 3D view is shown; object or quality changes swap the model and dispose the previous one. Rendering on demand, pixel ratio capped at 2.
- Drag rotates (not below the ground), + / − and pinch zoom, the wheel zooms after a click on the model (otherwise the page scrolls), Reset view.
- Web by default; Lite by default when the browser reports ≤4 GB of memory. 3D/2D and Web/Lite are remembered.
- Fallback to 2D: no WebGL2, lost context, missing or broken GLB, file without `building_main`. The rest of the page keeps working.

Code: `frontend/src/components/scene/` (`InfrastructureViewer3D`, `viewer`, `modelRegistry`, `componentSelection`, `infrastructureBindings`, `cameraFit`, `InfrastructureDetails`).

## Screenshots

![School](media/3d-school.png)
![School, low fuel and stalled generator](media/3d-school-critical.png)

Residential and hospital below use **test data injected in the browser** (no backend config yet):

![Residential](media/3d-residential-test-data.png)
![Hospital](media/3d-hospital-test-data.png)

## Limitations

- Signs built into the geometry are in English.
- No floating markers or energy-flow animation in 3D; flows remain in the 2D view.
- The 2D scheme is the designer's single building, the same for every object.
- The school has no `pump_unit` group, so a pump outage appears in alerts and services, not on the model.
