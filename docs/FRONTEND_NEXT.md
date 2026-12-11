# Frontend — Next Session

> Read `CLAUDE.md`, `docs/FRONTEND_STATUS.md` and `frontend/README.md` first. Branch: `feature/frontend`.
> Presentation: **13 December 2026**. Do not merge into `main`.

## 0. Start-of-session checks
1. `git fetch --all` and look at `origin/feature/backend`:
   - did `contracts/openapi.json` change? → sync `src/types/api.ts`, the mocks (`src/mocks/*.json`, `mocks.test.ts`) and the adapters;
   - did a new field from the "API fields requested" list in FRONTEND_STATUS arrive? → drop the `PROPOSED` mark from it and flip the matching `capabilities` flag in `src/api/adapters/httpAdapter.ts`.
2. Check whether `design/` exists. If it does, F5 has priority (see §2).
3. `cd frontend && npm ci && npm run typecheck && npm run lint && npm test && npm run build`

## 1. Priority for the remaining time (demo first)

1. **Run against the real backend (F6 smoke).**
   - Start the backend from `feature/backend` and run `npm run dev` (Vite proxies `/api` to :8000).
   - Go through all five screens: empty `timeseries` gives "unavailable" charts; missing consumers and equipment give "unavailable" text.
   - Fix any shape mismatches in `src/domain/` (the normalisation layer), not in the pages.
2. **Saving plan (F4).** Once the optimizer output shape is agreed, replace the "Resource-saving plan" placeholder in Analytics with the plan list (`{consumer_id, action, priority_rank}` per ARCHITECTURE.md).
   - Add "Save plan" on the Demo panel → `api.savePlan()`. It only journals (safety rule 4); say so in the UI.
   - Never offer critical consumers for shedding.
3. **Alert acknowledgement.** Not in the contract. Propose `POST /api/v1/alerts/{id}/ack` before building any UI for it.
4. **Event Journal.** Pagination with "load more" (`offset`), and expandable `params` / `decision` details.
5. **Demo rehearsal mode.** Optionally keep the mock engine across full reloads (sessionStorage) so a rehearsal survives F5.

## 2. F5: applying the design (when `design/` arrives)
- Replace the values in `src/styles/tokens.css` first. Every component uses tokens only.
- Keep the semantic classes; restyle in `styles/components.css` and `styles/layout.css`.
- Status colours stay reserved; chart series use the `--series-*` tokens (validated palette; re-validate if the designer replaces it).
- Keep "not applicable" and "unknown" visually distinct from "OK".

## 3. Known limitations and tech debt
- The Dispatcher fetches N object details per poll. Fine for ≤ 20 objects; switch to an aggregated endpoint if one is added.
- The Analytics chunk is about 436 kB because of Recharts. It's lazy-loaded; consider `manualChunks` if it matters.
- Resource kind inference (no `kind` field) is heuristic and marked with `*` in the UI.
- Public mode is UI-only; the backend must protect the simulation endpoints.
- Testing-library's async timeout is 5 s (`src/test/setup.ts`) because cold lazy chunks are slow in jsdom.

## 4. Next-session prompt (copy-paste)

```
# SEAC — FRONTEND F4/F6: plan UI + real backend integration

You are the Senior Frontend Developer (Developer 2) on SEAC. Branch: feature/frontend only. Do not merge into main.
Presentation is 13 December.

Read: CLAUDE.md, docs/FRONTEND_STATUS.md, docs/FRONTEND_NEXT.md, frontend/README.md, contracts/, design/ (if present),
and the latest origin/feature/backend (BACKEND_STATUS.md, backend/app/models/api.py).
Do not change backend/, configs/ or contracts/ without agreement with Developer 1.

1. Sync: if openapi.json changed, update src/types/api.ts, the mocks, mocks.test.ts and the adapters (src/domain/ for
   normalisation); flip capabilities in httpAdapter.ts for agreed features; drop the PROPOSED mark from fields that landed.
2. Integration smoke test with the real backend (Vite proxy): all five screens, empty states, errors; fix mismatches in
   the domain/adapter layer.
3. If the optimizer and plan contract is agreed: replace the saving-plan placeholder in Analytics; add "Save plan" to the
   Demo panel (journaling only, safety rule 4; critical consumers are never offered for shedding).
4. Event Journal: offset pagination, params/decision details.
5. If design/ appeared: apply the tokens through styles/tokens.css (F5); otherwise don't spend time on design.
6. Keep EN/UK complete; tests must stay free of console.error.

When done: npm ci, typecheck, lint, test, build; check the browser console; review git diff; commit; push to
feature/frontend; update docs/FRONTEND_STATUS.md and docs/FRONTEND_NEXT.md; stop.
```
