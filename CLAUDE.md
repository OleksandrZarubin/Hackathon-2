# CLAUDE.md — SEAC Project Rules

> **Read this file at the start of every session.**  
> These rules govern all Claude Code agents working on this project.

## Project

SEAC — Smart Energy & Autonomy Coordinator  
INTITA Hackathon 2026 · Presentation: 13 December 2026  
Stack: Python/FastAPI backend + React/TypeScript frontend.

## Directory Ownership

| Directory | Owner | Do not touch if you are |
|---|---|---|
| `backend/` | Developer 1 | Developer 2 |
| `frontend/` | Developer 2 | Developer 1 |
| `contracts/` | Both — coordinate before changing | — |
| `configs/objects/` | Both can add, never delete existing | — |
| `configs/scenarios/` | Developer 1 creates, Developer 2 reads | — |
| `docs/` | Both read, each updates their own STATUS file | — |
| `design/` | Designer adds files; developers read-only | — |

**Never edit a file owned by the other developer's directory.**  
If a contract change is needed, discuss it first and update `contracts/openapi.json` together.

## Branches

| Branch | Purpose |
|---|---|
| `main` | Stable, tested, integrated product |
| `feature/backend` | Developer 1 work |
| `feature/frontend` | Developer 2 work |
| `setup/foundation` | Foundation work (current session) |

Do not push directly to `main`. Open a PR; both developers review before merge.

## API Contract

The single source of truth is `contracts/openapi.json`.  
`contracts/object.schema.json` is the object config schema.

**When you change an API response shape:**
1. Update `contracts/openapi.json`.
2. Update the Pydantic model in `backend/app/models/api.py`.
3. Update the TypeScript type in `frontend/src/types/api.ts`.
4. Update the mock in `frontend/src/mocks/`.
5. Tell the other developer (commit message or PR description).

## Safety Rules — Non-negotiable

1. **No physical actuation.** Never add code that communicates with SCADA, Modbus, BACnet or any actuator.
2. **Critical consumers are never auto-shed.** `priority: critical` → `sheddable: false` enforced by Pydantic.
3. **ML is advisory only.** The Isolation Forest module must not write to `registry` or `sim_engine`.
4. **Operator confirmation = journaling only.** `plan/save` does not change simulator state.
5. **Reserve levels are hard bounds.** The optimizer must respect `resource.reserve_level`.

See `docs/SAFETY_REQUIREMENTS.md` for full requirements.

## Code Style

### Python
- Ruff for linting: `cd backend && .venv/Scripts/ruff check app tests`
- Pydantic v2 models: use `StrictModel` (extra="forbid") for all API and config models.
- Tests: Pytest + anyio (async). Keep test count rising.
- No `print()` in production code — use `logging`.

### TypeScript / React
- TypeScript strict mode.
- No `any` types in `src/types/` or `src/api/`.
- `useTranslation()` for all user-visible text.
- Never call `fetch` or `axios` directly in page components — use `src/api/client.ts`.
- Component files: PascalCase. Utility files: camelCase.

## i18n

- Both `src/i18n/en.ts` AND `src/i18n/uk.ts` must be updated together.
- `I18nNamespace` type enforces this at compile time.
- Ukrainian translation is not optional — this platform is for Ukrainian communities.

## Object Configs

- New objects: add a JSON file to `configs/objects/`.
- Validate locally: `cd backend && .venv/Scripts/python -c "from app.models.object_config import ObjectConfig; import json; ObjectConfig.model_validate(json.load(open('../configs/objects/<file>.json')))"`.
- Never delete existing config files from `configs/objects/`.
- Do not finalize the list of community objects without user approval.

## Documentation

After each session, update the relevant status file:
- Developer 1 → `docs/BACKEND_STATUS.md`
- Developer 2 → `docs/FRONTEND_STATUS.md`

## Running Checks Locally

```bash
# Backend
cd backend
.venv/Scripts/python -m pytest tests/ -v         # tests
.venv/Scripts/ruff check app tests               # lint
.venv/Scripts/uvicorn app.main:app --reload      # server

# Frontend
cd frontend
npm install                                      # first time
npx tsc --noEmit                                 # type check
npm run dev                                      # dev server (real backend)
VITE_USE_MOCK=true npm run dev                   # dev server (mock mode)
npm run build                                    # production build
```

## Commit Convention

```
type(scope): short description

feat(backend): implement battery SoC model
fix(frontend): correct timeseries polling interval
docs: update BACKEND_STATUS
test(backend): add anomaly detector unit tests
chore: update dependencies
```

Co-authored commit attribution line (required):
```
Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
```
