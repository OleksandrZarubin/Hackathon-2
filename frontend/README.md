# SEAC Frontend

React 19 + TypeScript + Vite SPA for SEAC (Smart Energy & Autonomy Coordinator).

## Commands

```bash
npm install
npm run dev              # dev server (data source from .env.local, see below)
npm run typecheck        # tsc -b
npm run lint             # oxlint
npm test                 # vitest (jsdom)
npm run build            # typecheck + production build
```

## Data source: Mock API ↔ FastAPI

All data goes through `src/api/client.ts` (`api.*`). It delegates to an
`ApiAdapter` (`src/api/adapter.ts`), of which there are two:

| Adapter | File | When |
|---|---|---|
| Mock (in-browser, stateful simulation) | `src/api/adapters/mockAdapter.ts` | `VITE_USE_MOCK=true`, or `?api=mock` |
| HTTP (contracts/openapi.json) | `src/api/adapters/httpAdapter.ts` | default, or `?api=http` |

`?api=…` in the URL overrides the env setting and is remembered in localStorage
(`seac-api-mode`), so a demo can switch sources without a rebuild. The header
badge shows the active source.

HTTP base URL: `VITE_API_BASE`. Leave it empty in development — the Vite dev
server proxies `/api` and `/health` to `VITE_PROXY_TARGET` (default
`http://localhost:8000`). See `.env.example`.

Both adapters throw `ApiError` (`kind`: network / timeout / not_found / http / parse);
`QueryState` renders localized messages for them.

Mock fixtures live in `src/mocks/*.json` and are contract-shaped
(`mocks.test.ts` guards that). Summaries, alert counts and timeseries are
derived, so adding an object = adding one entry to `objects.json`.

## Structure

```
src/
  api/          client, adapter interface, adapters, errors
  app/          layout, route table, 404
  components/   shared UI (LanguageToggle, ApiModeBadge, QueryState)
  hooks/        useApiQuery (loading/error/polling)
  i18n/         en.ts (reference), uk.ts, localized.ts (LocalizedText picker)
  mocks/        fixtures
  pages/        five screens
  types/api.ts  mirrors contracts/openapi.json
```

## Rules

- No `fetch`/`axios` in pages — use `api` from `src/api/client.ts` via `useApiQuery`.
- No hardcoded user-visible text — `t("…")`; add keys to **both** `en.ts` and `uk.ts`
  (compile-time + `i18n.test.ts` enforce parity). Backend `LocalizedText` → `useLocalized().loc()`.
- Never assume a fixed list of objects or resources — render what the API returns.
- Styling in `src/index.css` is temporary/neutral until designer tokens arrive (F5).
