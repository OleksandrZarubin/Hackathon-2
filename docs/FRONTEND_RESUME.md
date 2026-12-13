# Frontend — Resume Point (design + motion)

> **Outdated (historical, 2026-12-12).** Current state: `FRONTEND_STATUS.md`.

> Paused by the user on 2026-12-12. Presentation: **13 December 2026**.
> Branch `feature/frontend` only. **No merge into `main`** without the team's permission.
> Read first: `CLAUDE.md`, this file, `docs/FRONTEND_STATUS.md`, `design/DESIGN_GUIDELINES.md` (Russian motion brief).

## 0. Where we stopped — exactly

- **No design, motion or API 0.4.0 code has been written yet.** Only analysis and planning were done. `frontend/` is unchanged since `fe4a130`.
- Baseline re-checked at the pause: typecheck OK, lint clean, **152/152** tests, build OK.
- Designer files are committed in `1efddf0` (`design/`, read-only for developers).
- Backend moved to `32d437c` = **API 0.4.0** (B5/B6: rule-based anomalies + Isolation Forest). The frontend is still on 0.3.1.
- Items marked *(plan)* are proposals from the analysis: not built, not verified, free to change.

## 1. Task and rules from the user (condensed)

**Design:** put the approved design onto the existing working frontend. Main Page first, then Demo Page.
**Motion:** one consistent motion system, idea "SEAC — Living Energy System": restrained, precise, functional.

- No new React project; keep the API client and business logic; no rewrite for the sake of looks.
- Never replace backend data with numbers from the mockups. No fake data, events, ML results or loaders.
- Do not change `backend/`, `configs/` or the API contract. Keep EN/UK complete.
- No unconfirmed claims about product effectiveness. Illustrative figures on Main must be labelled as demonstration.
- Elements missing from the design but needed by the app: integrate in the same visual system and record them for the designer.
- Functionality, correctness and stability come before effects. No heavy dependencies without justification.
- Safety: plan confirmation is journaling only (never show equipment switching off); critical consumers are never shed; ML is advisory.

**Demo must keep:** object selection, live telemetry, charts, electricity/water/temperature/fuel monitoring, scenarios, virtual-time control, autonomy forecast, optimizer, strategy comparison, recommendations, plan confirmation, event journal, Isolation Forest.
**States to support:** Normal, Warning, Critical, Blackout, Loading, Error, Unavailable, Empty.
**"Try Demo"** on Main must open the working Demo.

## 2. Design materials

| File | Content |
|---|---|
| `design/main/main.png` | Main Page, 1920×1080 |
| `design/demo/demo.png` | Demo Page, 1920×1080 |
| `design/*/source/colors.txt` | Colours (below) |
| `design/assets/images/main-house.png` | Isometric building. **Actually WebP with alpha**, 2048×2048, 8.3 MB. The RGB halftone ring is baked into the image. Must be compressed for the web |
| `design/assets/icons/vector.png` | Settings gear, 34×33 |
| `design/assets/fonts/` | Inter Medium, SemiBold, ExtraBold (TTF, ~343 KB each; convert/subset to WOFF2, Latin + Cyrillic) |
| `design/DESIGN_GUIDELINES.md` | Motion brief, P0/P1/P2 priorities |

**Colours.** Main: black `#000000`, white `#FFFFFF`, grey `#9FA1AC`, dark grey `#717171`, green `#72FDD3` 70 %, purple `#A098FD`, orange `#F59D8F` 37 %.
Demo: main green `#72FDD3`, light green `#D8FFF3`, light blue `#AFC8FE`, light orange `#F2C2A8`.

**Visual system.** White background, large soft purple/orange corner glows, white cards with a ~2 px grey border and large radius (~24–30 px), Inter, black primary button, mint (`#72FDD3`) for active/Start. Light theme only.

**Main layout.** Header ~60 px: "SMART ENERGY" (ExtraBold) left, centred nav, right language button "UA" and black "Demo ↗". Two equal cards (~880×745 px, gap ~48 px, page margin 70 px):
- left: "SMART ENERGY COORDINATOR" (very large ExtraBold), grey paragraph, black "Launch the program ↗", outlined "About us", small caption "Громадський простір Factory Dream"; glow top-left and bottom-right;
- right: the building with the RGB ring.

**Demo layout.** Same header with a gear on the right. Three columns (~320 / ~1048 / ~310 px):
- top: "INFRASTRUCTURE MONITORING / Simulation workspace / Virtual time", five metric cards, object select;
- left: Scenario control (numbered scenario buttons, initial battery charge slider, speed, Start, Reset), Service availability list;
- centre: large model card with the building, below it Resource telemetry and Event journal;
- right: Critical service autonomy, Strategy comparison, Recommended plan, Isolation Forest.

**Gaps and conflicts in the mockups (record for the designer):**
1. Placeholder text: Lorem ipsum, nav "Про проєкт" ×3, "Water reserve" card ×3, typo "Water suppuly".
2. "3D SIMULATION MODEL": no GLB/GLTF exists, only a flat image. Must **not** be presented as 3D; title it as an infrastructure scheme.
3. "Initial battery charge" slider: the API has no such parameter. Show the real current charge read-only, or drop it.
4. "Residential complex" in the mockup vs the backend object, which is a school: use the API name.
5. No mockups for mobile, burger menu, modal, notifications, warning/critical/blackout, loading/error/empty, or the Dispatcher, Analytics, Journal and Status pages. No sidebar in the design.
6. Mint text on white ("Available") has too little contrast: use a darker green for text.
7. Only one object image. The "RGB Chromatic Aberration" reference is not a separate file; the ring in `main-house.png` is the only visible example.

## 3. Component status

### Implemented earlier and reusable (`frontend/src`)
- API layer (`api/`), polling (`hooks/useApiQuery.ts`), EN/UK, selected object, operator token.
- Pages: Resident (`/`), Dispatcher, Analytics, Events, Demo — working, neutral style.
- `TelemetryChart`, `OptimizerPanels` (forecast, plan, preview, strategies, confirmation), `EventBits`, `ResourceLevelBar`, `AutonomyIndicator`, states, `StatusBadge`, `ObjectSelector`.
- `styles/tokens.css` — all colours come from here, so the new palette starts here.

### In progress
- None in code. Analysis of the design, brief, frontend and backend 0.4.0 is complete.

### To build
**P0**
- [ ] API 0.4.0 sync (section 4).
- [ ] Tokens from the design + Inter WOFF2 + compressed image; light theme only (the current dark scheme has no design).
- [ ] Motion tokens: instant 80–100, fast 120–180, normal 200–300, slow 350–500, reveal 500–700 ms, ambient 12–20 s; easings standard/emphasized `(0.2,0,0,1)`, enter `(0,0,0.2,1)`, exit `(0.4,0,1,1)`.
- [ ] Header, burger menu (Escape, stagger), page transitions, settings modal (gear).
- [ ] Main Page. Demo Page layout over the existing logic.
- [ ] Button/card/select/tab/toggle microinteractions; modal; notifications without duplicates.
- [ ] Animated numbers (200–500 ms, tabular numerals, no restart on an equal value), progress bars, status transitions.
- [ ] Charts: event markers, no replay on poll. Optimizer result reveal. Skeletons. `prefers-reduced-motion`.

**P1**
- [ ] Living Energy Field, hero sequence (700–1200 ms), scroll reveals, feature cards with small illustrations, cursor response.
- [ ] Electricity / water / heating / connectivity flows on the scheme; infrastructure highlighting; Isolation Forest chart with threshold.

**P2** — Three.js, complex models, particles: do not start before P0 and main P1 are done.

**Docs at the end:** `docs/MOTION_DESIGN_REPORT.md` (only what was actually verified), notes for the designer, `FRONTEND_STATUS.md`.

## 4. API 0.4.0 — what to sync

Source: `origin/feature/backend` @ `32d437c` (`contracts/openapi.json`, `docs/FRONTEND_API_HANDOFF.md`, `docs/ANOMALY_RULES.md`, `docs/ML_MODEL.md`). Copy `openapi.json` byte-identical, as in earlier syncs.

- **New** `GET /api/v1/simulation/ml/status?history_limit=200` → `MLModelStatusResponse`: `status` (`ready` | `not_trained`), `load_error`, `version`, `trained_at`, `threshold`, `evaluation`, `training_dataset`, `active_object_id`, `active_object_compatible`, `current_score`, `current_is_anomaly`, `score_history[{ts_minute, score, is_anomaly}]`. Never 404s; `not_trained` is a normal state.
- Higher score = more anomalous. **Not a probability of failure** — say so in the UI.
- New telemetry channels: `generator_power_kw` (kW), `ml_anomaly_score` (unit `score`; absent without a model).
- New event category `anomaly` and codes (EN/UK needed): `anomaly.voltage_sag`, `voltage_surge`, `load_abnormal`, `battery_soc_low`, `battery_overheat`, `water_level_low`, `fuel_level_low`, `indoor_temp_out_of_range`, `sensor_out_of_range`, `resource_critical_reserve`, `ml_detected`. Official texts: `backend/app/event_messages.py`.
- Files to change: `types/api.ts`, `api/adapter.ts`, `httpAdapter.ts`, `client.ts`, `mockAdapter.ts` (ML unsupported, no invented scores), `domain/quantities.ts`, `domain/events.ts`, `i18n/{en,uk}.ts`, `i18n.test.ts`, `AnomalyPanel.tsx`. Remove the proposed `ObjectDetail.anomaly_score`.

## 5. Implementation plan *(plan)*

- **Routes:** `/` becomes the Main Page; the Resident page moves to `/status`; `/demo` gets the new workspace. `App.test.tsx` opens `/` as the Resident page in many tests and uses the labels "Старт", "Пауза", "Сценарій", "Швидкість": update the tests deliberately. Public mode hides Demo, so the Main CTA must not lead to a hidden page.
- **No animation library:** CSS + small hooks are enough (reduced motion, in-view, animated number, new ids). Native `<dialog>` for the modal; check jsdom support. Keep native `<select>`, with `appearance: base-select` as progressive enhancement.
- **Living Energy Field:** the ring in the image is three rings shifted sideways (violet left, green centre, red right), i.e. chromatic aberration. Cut the building out of the image and draw the ring with three CSS radial-gradient layers behind it, plus a white-dot halftone overlay. Fallback: the original image.
- **Flows:** SVG over the building plus labelled nodes (grid, solar, battery, generator, water, heating, connectivity). Drive them only from telemetry (`grid/solar/generator/battery_power_kw`) and `runtime-state.services`; no data → no flow; paused simulation → paused flow. **Check the sign of `battery_power_kw`** in `backend/app/modules/digital_twin.py` before drawing the direction (not confirmed yet).
- **Blackout state:** from a non-resolved `grid.outage` alert, never from the scenario button.
- **Event markers on charts:** events carry wall-clock `raised_at`; match it to the telemetry points' `created_at` to get `simulation_minute`.
- **Optimizer on Demo:** move the logic of `pages/analytics/OptimizerSection.tsx` into a shared hook; compact cards on Demo, full panels stay on Analytics.
- **Recharts:** leave `isAnimationActive` off for polled data (its transitions redraw the line); animate only a leading dot.
- **Isolation Forest bar:** show the score against the threshold, not as a percentage.

## 6. Known issues and open questions

- The frontend does not know API 0.4.0: anomaly events show the "other" icon and the backend's text; new telemetry channels fall into "other" charts; the ML panel always says "Unavailable" and its text ("being implemented") is outdated.
- No visual browser check has been done for the recent sessions. The Chrome extension was disconnected; Playwright tools appeared in the last session but were not used.
- Only `school-a1` exists on the backend.
- `normal-day`, `voltage-sag` (sag at minute 30, 5 min), `extended-outage` (outage minutes 10–470), `prolonged-outage` (72 h). The mockup shows three; all four should stay selectable. Best optimizer demo: `prolonged-outage`, 72 h target.
- Not committed on purpose: `docs/FRONTEND_API_HANDOFF.md` (Developer 1's, an outdated copy) and the stray file `ync backend B2 API contracts…` (`less` output, safe to delete by hand).

## 7. How to continue

```bash
git fetch --all && git switch feature/frontend && git pull --ff-only
git log --oneline -3 origin/feature/backend          # newer than 32d437c?
cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build

# Real backend (never edit the repo's backend/)
git worktree add --detach <scratch>/backend-b6 origin/feature/backend
cd <scratch>/backend-b6/backend && python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
.venv/Scripts/uvicorn app.main:app --port 8000
# frontend: npx vite --port 5179 --strictPort → http://localhost:5179/?api=http
# afterwards: stop both processes, git worktree remove --force <scratch>/backend-b6
```

Order: **1)** API 0.4.0 sync + tests → commit. **2)** Tokens, fonts, image, motion tokens, header → commit. **3)** Main Page → commit. **4)** Demo Page → commit. **5)** P0 motion, states. **6)** P1. **7)** Browser check of all scenarios, EN/UK, reduced motion, console; reports; push.

With one day left, steps 1–4 and P0 matter most; P1 only if the demo is stable.
