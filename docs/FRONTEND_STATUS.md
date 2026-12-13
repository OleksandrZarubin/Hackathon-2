# Frontend Status

> Updated by Developer 2. Last update: **2026-12-13** (release day).
> Older session logs were removed because they contradicted the current state; they are in git history (`git log -p docs/FRONTEND_STATUS.md`).

## Current state

| Area | State |
|---|---|
| Pages: Main, Resident, Dispatcher, Analytics, Events, Demo | ✅ |
| API 0.4.0 (rule-based anomalies, Isolation Forest), EN/UK, mock mode | ✅ |
| Designer layout for Main and Demo, motion system, living colour field | ✅ |
| **Digital twin on the Demo page**: 3D model or preview with animated energy links, same telemetry cards | ✅ see `3D_INTEGRATION_REPORT.md` |
| Release checks | ✅ see `FRONTEND_RELEASE_REPORT.md` |

Checks on 2026-12-13: typecheck OK, lint clean, **204/204** tests, production build OK.

## Demo layout polish (branch `feature/demo-layout-polish`, not merged)

Three-area Demo workspace with collapsible panels; 210/210 tests, checked in a browser against backend `3696754`. See `DEMO_LAYOUT_POLISH_REPORT.md`.

## Not verified / open

- Residential and hospital models were checked with **intercepted test data**: backend `32d437c` has only `school-a1`, and `OBJECT_MODEL_MAPPING.md` does not exist yet. After Developer 1 pushes, confirm the ids `residential-osbb-a1` and `hospital-a1`.
- Not checked on real phones or tablets (touch), Safari or Firefox. FPS of the 3D view was not measured. A live charging battery was not observed (direction is unit-tested).
- `MOTION_DESIGN_REPORT.md` is not written.

## For Developer 1

1. Push the residential and hospital configs; if the ids differ, change `frontend/src/components/scene/modelRegistry.ts` (an unknown id still gets a model by `category`).
2. Optional: telemetry or runtime status for HVAC, communications, the service block and the medical unit. The UI shows "no data" for them.
3. The Isolation Forest reports "unusual readings" in the first minutes of `prolonged-outage` (score at the 0.55 threshold). Be ready to explain it, or check the threshold.
4. Still wanted: `kind` and `reserve_level` on `ResourceState`; a structured code instead of `estimated_resource_effect`.

## Agreed decisions that still apply

- `speed_factor` ×60 = 1 virtual minute per real second.
- Plan confirmation only writes to the journal; critical consumers are never shed; ML is advisory.
- The frontend never invents backend values; missing data is shown as unavailable.
- Optimizer demo case: `school-a1` + `prolonged-outage` + 72 h target.

## Running

```bash
cd frontend
npm ci
npm run dev                      # real backend on :8000
VITE_USE_MOCK=true npm run dev   # without a backend
```
