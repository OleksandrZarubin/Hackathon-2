# Frontend — Next Session

> Read `CLAUDE.md`, `docs/FRONTEND_STATUS.md` and `frontend/README.md` first. Branch: `feature/frontend`.
> Presentation: **13 December 2026**. Do not merge into `main`.

## 0. Start-of-session checks
1. `git fetch --all`. Look at `origin/feature/backend` (BACKEND_STATUS.md, BACKEND_NEXT.md, `backend/app/models/api.py`) and check whether **FRONTEND_API_HANDOFF.md** exists.
2. If `contracts/openapi.json` changed:
   - update `src/types/api.ts`, `src/mocks/*` with `mocks.test.ts`, and the adapters;
   - put normalisation in `src/domain/`;
   - flip `capabilities` in `httpAdapter.ts` for features that landed.
3. Check whether `design/` exists. The designer is doing the Resident page and the Demo panel: apply their layout, keeping the data listed in FRONTEND_STATUS → "Designer coordination".
4. `cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build`
5. Real backend, without touching `backend/`. Use a scratch worktree:
   ```bash
   git worktree add --detach <scratch>/backend-b origin/feature/backend
   cd <scratch>/backend-b/backend && python -m venv .venv && .venv/Scripts/python -m pip install -r requirements.txt
   .venv/Scripts/python -m uvicorn app.main:app --port 8000
   # frontend: npm run dev → http://localhost:5179/?api=http (Vite proxies /api → :8000)
   ```
   Remove it afterwards with `git worktree remove --force <path>`.

## 1. Priorities (demo first)
1. **Agreed backend changes** (FRONTEND_STATUS → "Agreed backend decisions"): when the contract arrives, sync types/adapters/mock/tests.
   - `ts` as virtual Unix seconds + `simulation_minute`: use `simulation_minute` for the sim-time axis, then remove `timeBaseOf()`.
   - `simulation_run_id`: add to types; optionally filter the journal by run.
   - Real `ObjectDetail.alerts` and auto-resolved events need no UI emulation — just verify.
2. **`speed_factor` semantics**: once Developer 1 settles it, restore a unit label on the Demo speed select (now neutral "×N") and align the mock.
3. **Design:** apply the designer's Resident and Demo layouts by swapping tokens and markup, keeping the components.
4. **Event Journal:** `offset` pagination ("load more"); expandable `params` / `decision`.
5. **Alert acknowledgement:** not in the contract. Propose `POST /alerts/{id}/ack` first.

## 2. Known limitations
- Only `school-a1` exists on the backend; the other three objects exist only in the mock.
- Forecast / plan / compare / virtual-execute act on the **active run only** (409 otherwise); the UI calls them only for the active object. Plan ≈ 17 s, compare ≈ 21 s on the real backend (click-only, 120 s timeout).
- The mock never provides forecasts or plans (`capabilities.optimizer = false`).
- `estimated_resource_effect` (free English text) is not shown.
- Resource kind inference, marked `*`, stays until `kind` is in `ResourceState`.
- The Dispatcher loads N object details per poll; fine for a few objects.
- Public mode is UI only. Set `SEAC_DEMO_TOKEN` on the server to really protect mutating endpoints; the operator enters it on the Demo panel.

## 3. Next-session prompt (copy-paste)

```
# SEAC — FRONTEND: AGREED CONTRACT CHANGES + DESIGN

You are Developer 2 (frontend) on SEAC. Branch: feature/frontend only. Do not merge into main.
Presentation is 13 December.

Read: CLAUDE.md, docs/FRONTEND_STATUS.md, docs/FRONTEND_NEXT.md, frontend/README.md, contracts/,
design/ (if present), origin/feature/backend (BACKEND_STATUS.md, FRONTEND_API_HANDOFF.md, models/api.py).
Do not change backend/, configs/ or contracts/ without agreement with Developer 1.

1. Sync with the contract: types, mocks with mocks.test.ts, adapters, capabilities. Normalise in src/domain/.
2. If the contract now has virtual-epoch ts + simulation_minute, simulation_run_id, real ObjectDetail.alerts and
   auto-resolved events (agreed 2026-12-12): sync types, adapters, mock, tests. Do not emulate anything not in the contract.
3. If design/ has the Resident and Demo mockups: apply them through tokens.css and the layout CSS, reusing the components.
4. Event Journal: offset pagination plus params/decision details.
5. Check against the real backend in a scratch worktree (see FRONTEND_NEXT.md §0.5), in both EN and UK.

When done: npm ci, typecheck, lint, test, build; browser console; git diff; commit; push to feature/frontend;
update FRONTEND_STATUS.md and FRONTEND_NEXT.md; stop.
```
