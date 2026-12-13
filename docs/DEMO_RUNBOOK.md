# Demo Runbook — SEAC, 13 December 2026

> Windows PowerShell commands, run from the **repository root**
> (`Hackathon-2\`). Uses the committed virtual environment —
> `.\.venv\Scripts\python.exe` — no fresh install needed on the demo
> machine if `backend\.venv` already exists; see §1 if it doesn't.

## 1. One-time setup (skip if `backend\.venv` already exists)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
cd ..
```

Frontend (separate terminal, only if you need to rebuild it — the
built-in dev server is usually already running):

```powershell
cd frontend
npm install
cd ..
```

## 2. Start the backend

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Leave this running. Verify it's healthy in a second terminal:

```powershell
curl http://localhost:8000/health
curl http://localhost:8000/api/v1/objects
```

`GET /api/v1/objects` must list all three: `school-a1`,
`residential-osbb-a1`, `hospital-a1`.

**No internet required after setup.** The ML model artifact
(`data/ml/model/isolation_forest.joblib`) is already committed; nothing
is downloaded at request time.

## 3. Start the frontend

```powershell
cd frontend
npm run dev
```

Open the printed URL (default `http://localhost:5173`). The Demo Page
talks to the backend on `:8000` through the Vite proxy by default — no
`VITE_USE_MOCK` env var needed for a real backend demo.

## 4. Recommended demo sequence

Full reasoning and measured numbers: `docs/MULTI_OBJECT_EXPERIMENTS.md`.

### 4.1 — School A1: the complete before/after story (primary demo)

```powershell
curl -X POST http://localhost:8000/api/v1/simulation/start `
  -H "Content-Type: application/json" `
  -d '{"object_id": "school-a1", "scenario_id": "prolonged-outage", "speed_factor": 360}'
curl -X POST http://localhost:8000/api/v1/simulation/resume
```

On the Demo Page: select **School A1**, scenario **Prolonged Outage**,
speed **×360** (fast playback — one simulated minute every ≈0.17s, see
`docs/FRONTEND_API_HANDOFF.md`'s auto-advance section), press **Play**.

While it runs, open Object Analytics and:
1. Point at the **Autonomy Forecast** panel — limiting factor: `fuel`,
   ≈42.7h without any plan.
2. Click **Compute plan** (target 72h) — status **feasible**, sheds
   `admin-it` + `classrooms` only.
3. Click **Compare strategies** — shows A (fails, 80.21 kWh critical
   unserved) vs B (over-sheds, 3 consumers) vs C/SEAC (2 consumers, less
   collateral damage, same result).
4. **Preview** (virtual execute) the plan, then **Confirm** — journaled
   only, nothing physically changes (S-4).

### 4.2 — Residential OSBB A1: the honest "can't fully meet the target" case

```powershell
curl -X POST http://localhost:8000/api/v1/simulation/reset
curl -X POST http://localhost:8000/api/v1/simulation/start `
  -H "Content-Type: application/json" `
  -d '{"object_id": "residential-osbb-a1", "scenario_id": "prolonged-outage", "speed_factor": 360}'
curl -X POST http://localhost:8000/api/v1/simulation/resume
```

Compute plan (target 72h) → status **`partial_solution`** — the UI must
show this as "best effort, target not met," never as success. Narrate:
the building's own household load isn't sheddable by the OSBB, so even
the best plan can't stretch the fuel reserve to 72h (reaches ≈30h). This
is the honest-reporting feature working as intended, not a bug to hide.

### 4.3 — Hospital A1: the resilience case

```powershell
curl -X POST http://localhost:8000/api/v1/simulation/reset
curl -X POST http://localhost:8000/api/v1/simulation/start `
  -H "Content-Type: application/json" `
  -d '{"object_id": "hospital-a1", "scenario_id": "prolonged-outage", "speed_factor": 360}'
curl -X POST http://localhost:8000/api/v1/simulation/resume
```

Compute plan (target 72h) → status **`no_action_needed`**. Narrate:
critical medical load (ICU/OR monitors, ventilation, critical lighting,
water) is never shed under any strategy; the generator/fuel margin
already covers the full 72h scenario without shedding anything else
either. Say explicitly on-mic: this means "adequate margin for this
scenario," **not** "infinite autonomy" — the forecast panel's
`horizon_exceeded: true` is a scope statement, not a guarantee.

### 4.4 — Shorter scenarios, any object

`voltage-sag` (2h) and `extended-outage` (8h) work identically for all
three objects — useful as a quick sanity check before the main
`prolonged-outage` run, or if time is short:

```powershell
curl -X POST http://localhost:8000/api/v1/simulation/reset
curl -X POST http://localhost:8000/api/v1/simulation/start `
  -H "Content-Type: application/json" `
  -d '{"object_id": "<school-a1|residential-osbb-a1|hospital-a1>", "scenario_id": "voltage-sag", "speed_factor": 60}'
curl -X POST http://localhost:8000/api/v1/simulation/resume
```

## 5. Resetting between runs

```powershell
curl -X POST http://localhost:8000/api/v1/simulation/reset
```

This discards the running twin (sim time, telemetry history for the
*current run*) but never touches the config JSON on disk and never
deletes the Event Journal's history (`GET /events` still has it,
filterable by `simulation_run_id`).

## 6. If something looks wrong mid-demo

- **"No simulation is active" (409)**: you forgot `start` + `resume`
  (or called `step`/`pause` before `start`). Re-run §4's two `curl`
  commands for the object you want.
- **ML panel shows "unavailable" / `not_trained`**: check
  `GET /simulation/ml/status` — if `status` really is `not_trained`, the
  model artifact is missing; this does not block anything else (rule-based
  detector keeps working). It should not happen on an unmodified checkout
  (`data/ml/model/isolation_forest.joblib` is committed).
- **Optimizer/compare feels slow**: expected — `optimization/plan` can
  take several seconds, `compare` can take 15-20+ seconds for `school-a1`
  (brute force over its 5 sheddable consumers), less for the other two
  (4 sheddable consumers each). Don't poll either on a timer.
- **Backend restarted mid-demo**: all in-memory state (journal,
  telemetry, the ML score history) is lost — this is a known, documented
  limitation (`docs/BACKEND_NEXT.md`: SQLite persistence is not yet
  implemented). Just `start`/`resume` again.

## 7. What NOT to claim on stage

- The Isolation Forest score is **not validated** for
  `residential-osbb-a1`/`hospital-a1` — say "the model runs for this
  object" if asked, not "the model works for this object"
  (`docs/OBJECT_MODEL_MAPPING.md` §5).
- `hospital-a1` surviving the full 72h scenario is **not** "infinite
  autonomy" — say "adequate margin for this scenario" (§4.3 above).
- `search_method: brute_force` being exhaustive for these three objects'
  consumer counts is a property of their size (≤5 sheddable consumers
  each), not a general proof of global optimality for an arbitrary future
  object (`app/modules/optimizer.py`'s own beam-search fallback exists
  for exactly that reason).
- No equipment here represents a specific real medical device, SCADA
  tag, or regulatory standard — all three objects are synthetic,
  reasoned engineering fixtures, not calibrated against a real facility
  (`docs/SAFETY_REQUIREMENTS.md` S-7, `docs/OBJECT_MODEL_MAPPING.md` §4).
