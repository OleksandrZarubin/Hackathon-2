# Frontend Status

> Updated by Developer 2 after each work session.

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| F1 | App structure, routing, i18n, API client, mock adapter | ✅ Done (2026-12-11) |
| F2 | Resident Dashboard + Dispatcher Dashboard (functional) | ⏳ Next |
| F3 | Object Analytics: resource charts, autonomy forecast, saving plan | — |
| F4 | Event Journal + Demo Control Panel | — |
| F5 | Designer mockups | Waiting for `design/` |
| F6 | Real backend integration | — |
| F7 | Testing, responsiveness, fixes, polish | — |

## F1 — DONE (2026-12-11, commit `69a4bcb`)

| Item | Where |
|---|---|
| `ApiAdapter` interface (one method per contract endpoint) | `src/api/adapter.ts` |
| HTTP adapter: fetch, 10 s timeout, URL encoding, `ApiError` kinds | `src/api/adapters/httpAdapter.ts` |
| Mock adapter: stateful sim (start/stop/step/reset), event filters + paging, timeseries filters, plan save → journal only | `src/api/adapters/mockAdapter.ts` |
| Source switch: `VITE_USE_MOCK`, `?api=mock\|http` (persisted), `setApiAdapter()` for tests; header badge shows source | `src/api/client.ts` |
| `useApiQuery` hook: loading/error, polling, hidden-tab pause, stale-response guard | `src/hooks/useApiQuery.ts` |
| `QueryState` (localized errors + retry) | `src/components/QueryState.tsx` |
| Route table + shared layout + 404 + `/analytics/:objectId` deep link | `src/app/` |
| i18n: typed keys, uk default, persisted toggle, `<html lang>`, `useLocalized()` for `LocalizedText` | `src/i18n/` |
| Mock fixtures (contract-shaped, 4 objects, electricity/battery/solar/water/fuel/heat/connectivity/temperature) | `src/mocks/` |
| Five pages migrated to the client, no hardcoded text | `src/pages/` |
| Neutral temporary CSS with status color variables | `src/index.css` |
| Vite dev proxy `/api`, `/health` → `VITE_PROXY_TARGET` | `vite.config.ts` |
| Vitest + Testing Library, 38 tests | `src/**/*.test.ts(x)` |
| CI: typecheck, lint, test, build | `.github/workflows/frontend.yml` |

Checks at end of F1: `npm run typecheck` ✅ · `npm run lint` ✅ (0 warnings) · `npm test` ✅ 38/38 · `npm run build` ✅

### Fixed from the foundation
- `uk.ts` failed typecheck: `en.ts` used `as const`, so `I18nNamespace` required English literals. Leaves are now widened to `string`.
- `react-i18next@15` did not support TypeScript 7, so `npm install` failed. Upgraded to i18next 27 / react-i18next 18, and recharts to 3.
- `mocks/objects.json` had duplicate `alerts` keys, so summaries carried an array instead of a count.
- CI `npx tsc --noEmit` checked nothing because the root tsconfig has `files: []`. It now runs `tsc -b`.
- `DemoPage` imported mock JSON directly, bypassing the API layer.
- Removed the Vite template assets and CSS. Removed `axios`, which was not used.

## Open items / coordination with Developer 1

1. **No `GET /api/v1/scenarios` in the contract.** The HTTP adapter serves a built-in catalogue (`src/api/scenarioCatalog.ts`) for now. Proposal: add the endpoint returning `ScenarioInfo[]` (`id`, `name`, `description`, `duration_minutes`).
2. **Simulation control responses have no schema** in `openapi.json` (`start/stop/step/reset`). The frontend assumes the backend skeleton shapes (`StartSimulationResponse` etc. in `src/types/api.ts`).
3. **`ResourceState` has no `kind`** (electricity/water/heat/fuel/connectivity/generic from `object.schema.json`). Icons and grouping per resource type in F3 would need it. Proposal: add an optional `kind` to `ResourceState`.
4. **Autonomy forecast and saving plan (F3)** have no endpoints in the contract yet.
5. `contracts/examples/` and `design/` do not exist yet. Mocks live in `src/mocks/`.

## Notes
- The local git config for this repo uses the GitHub noreply email, because GitHub email privacy rejected pushes made with the personal address.
