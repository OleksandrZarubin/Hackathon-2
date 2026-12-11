# SEAC — Smart Energy & Autonomy Coordinator

> **INTITA Hackathon 2026 · Presentation: 13 December 2026**

Local web platform for monitoring, simulation, analysis and optimization of community object autonomy.  
Designed for Ukrainian communities facing grid, water and heat disruptions.

## Quick Start

### Backend

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate        # Windows
# source .venv/bin/activate   # Linux/Mac
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
# → http://localhost:8000/health
# → http://localhost:8000/docs  (Swagger UI)
```

### Frontend

```bash
cd frontend
npm install
npm run dev
# → http://localhost:5173

# To develop without the backend:
# Copy .env.example to .env.local and set VITE_USE_MOCK=true
```

### Run Backend Tests

```bash
cd backend
pytest tests/ -v
```

## Architecture

```
backend/    FastAPI + simulation engine
frontend/   React SPA (5 screens)
configs/    Data-driven object & scenario configs
contracts/  OpenAPI spec + JSON Schema
docs/       Architecture, safety, roadmap
design/     Designer mockups (pending)
```

Full architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)  
Project concept: [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)

## Screens

| Screen | URL | Description |
|---|---|---|
| Resident Dashboard | `/` | Public community status board |
| Dispatcher Dashboard | `/dispatcher` | Object list + alert summary |
| Object Analytics | `/analytics/:id` | Resource states + timeseries |
| Event Journal | `/events` | Fault and decision log |
| Demo Control Panel | `/demo` | Scenario runner |

## Team

- **Developer 1** — backend, physics models, simulation, ML
- **Developer 2** — frontend, charts, i18n, design integration
- **Designer** — UI/UX mockups, design tokens

See [CLAUDE.md](CLAUDE.md) for team rules and coding standards.
