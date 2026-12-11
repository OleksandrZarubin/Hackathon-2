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
1. **B3/B4 data:** once the handoff arrives, write one mapper from the API response to `OptimizerView` (`domain/optimizer.ts`) and use it in `AnalyticsPage.tsx` in place of `OPTIMIZER = {}`.
   - Panels: Resource Autonomy, Limiting Resource, Plan, Recommended Actions, Strategy comparison, Baseline vs SEAC, Plan Confirmation.
   - If B3 fills `autonomy_hours`, the Resident, Dispatcher and Analytics screens pick it up without changes.
   - Keep `safePlan()`: critical consumers are never offered for shedding.
2. **Design:** apply the designer's Resident and Demo layouts by swapping tokens and markup, keeping the components.
3. **Event Journal:** `offset` pagination ("load more"); expandable `params` / `decision`. If the backend starts setting `resolved_at`, the "Active/Resolved" column already works.
4. **Alert acknowledgement:** not in the contract. Propose `POST /alerts/{id}/ack` first.
5. If the backend adds an autoplay loop: set `autoAdvance: true` in `httpAdapter.ts` and keep Step × N as a manual override.

## 2. Known limitations
- Only `school-a1` exists on the backend; the other three objects exist only in the mock.
- B2 `ts` = simulated minutes (contract says epoch seconds); `timeBaseOf()` handles both. Remove the heuristic once this is settled.
- Resource kind inference, marked `*`, stays until `kind` is in `ResourceState`.
- The Dispatcher loads N object details per poll; fine for a few objects.
- Analytics chunk is about 443 kB (Recharts, lazy).
- Public mode is UI only. The backend must protect the simulation endpoints.

## 3. Next-session prompt (copy-paste)

```
# SEAC — FRONTEND: B3/B4 DATA + DESIGN

You are Developer 2 (frontend) on SEAC. Branch: feature/frontend only. Do not merge into main.
Presentation is 13 December.

Read: CLAUDE.md, docs/FRONTEND_STATUS.md, docs/FRONTEND_NEXT.md, frontend/README.md, contracts/,
design/ (if present), origin/feature/backend (BACKEND_STATUS.md, FRONTEND_API_HANDOFF.md, models/api.py).
Do not change backend/, configs/ or contracts/ without agreement with Developer 1.

1. Sync with the contract: types, mocks with mocks.test.ts, adapters, capabilities. Normalise in src/domain/.
2. B3/B4: map the handoff responses into OptimizerView (domain/optimizer.ts) and pass them to the panels in AnalyticsPage.
   Do not invent fields; anything missing stays "pending".
3. If design/ has the Resident and Demo mockups: apply them through tokens.css and the layout CSS, reusing the components.
4. Event Journal: offset pagination plus params/decision details.
5. Check against the real backend in a scratch worktree (see FRONTEND_NEXT.md §0.5), in both EN and UK.

When done: npm ci, typecheck, lint, test, build; browser console; git diff; commit; push to feature/frontend;
update FRONTEND_STATUS.md and FRONTEND_NEXT.md; stop.
```
