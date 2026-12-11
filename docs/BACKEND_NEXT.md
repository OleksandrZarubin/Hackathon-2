# Backend Next Session — B3/B4: Autonomy Forecast & Resource Optimization

> Prepared at the end of the B2 (Physics Engine & Digital Twin) session.
> Copy the prompt below to start the next session on branch `feature/backend`.

## What B2 left you

- `backend/app/modules/`: electricity, battery, water, thermal, generator,
  dependencies, digital_twin, roles, solar, climate, state, view — a real,
  tested physics engine. 73 backend tests pass.
- `ObjectSummary`/`ObjectDetail.autonomy_hours` is `null` — B2 deliberately
  did not fabricate a number (ADR-010 in `docs/DECISIONS.md`). This is
  your field to fill in.
- `digital_twin.py` allocates consumers by a **fixed** priority order
  (critical → important → normal → deferrable) each step, from whatever
  power happens to be available *that step*. That is a direct physical
  consequence, not a plan — it is explicitly **not** the Resource
  Optimization Engine described in `docs/ARCHITECTURE.md`.
- `app/modules/roles.py` resolves battery/water/heat/fuel/generator/bus
  roles generically from `ObjectConfig` (kind + equipment.resource) — use
  it rather than hardcoding resource ids.
- Telemetry (`ObjectRuntimeState.telemetry`) has one sample per step with
  a small seeded, reproducible noise on voltage/current — meant for B6
  (Isolation Forest), not touched yet.
- Scenario fixtures: `configs/scenarios/{normal-day,voltage-sag,extended-outage}.json`.
  The 8h extended-outage does **not** currently exhaust the demo fixture's
  fuel tank (ends at ~333L of 500L) — if B4's optimization story needs a
  harder resource crunch to make shedding visibly necessary, consider
  either lengthening `extended-outage`'s `duration_minutes` or lowering
  `fuel-tank.capacity`/`initial_level` in `configs/objects/demo_school_a1.json`
  (coordinate with the other developer before editing a config others may
  already be building against).

## Prompt for the next session

```
# SEAC — B3/B4: AUTONOMY FORECAST & RESOURCE OPTIMIZATION

Продолжаем SEAC для INTITA Hackathon 2026 (презентация 13 декабря).

Работай исключительно в ветке feature/backend. Не редактируй frontend/ и
материалы дизайнера. Контракты — по согласованию, с явным списком
изменений для frontend-разработчика.

## 1. Перед началом изучи

- CLAUDE.md, docs/PROJECT_CONTEXT.md, docs/ARCHITECTURE.md,
  docs/SAFETY_REQUIREMENTS.md, docs/DECISIONS.md (особенно ADR-009, ADR-010)
- docs/BACKEND_STATUS.md, docs/BACKEND_NEXT.md (этот файл)
- backend/app/modules/ целиком — особенно state.py, roles.py,
  electricity.py, digital_twin.py
- backend/tests/test_physics.py, test_digital_twin.py

Независимый аудит подтвердил: 73 backend-теста проходят после B2.

## 2. Этап B3 — Autonomy Forecast Engine

Создай backend/app/modules/forecast.py.

Дано: текущее ObjectRuntimeState (из активного DigitalTwin) + ObjectConfig.
Нужно: оценка часов автономности — сколько времени объект продержится до
истощения первого критического ресурса, если текущие условия (нет сети,
текущая нагрузка, текущая генерация) не изменятся.

Это ПРОГНОЗ при фиксированных условиях, а не повторный прогон симуляции
вперёд произвольной длины — если выберешь делать fast-forward
симуляцию вместо аналитической оценки, явно задокументируй это решение
и его стоимость (производительность, детерминированность).

Замени null в autonomy_hours (ObjectSummary, ObjectDetail) на реальное
значение, когда идёт активная симуляция. Когда симуляция не запущена,
оставь null — у объекта в покое нет "деградации", от которой считать
автономность (или обоснуй другую семантику, если считаешь иначе, и
задокументируй её явно).

Не выдумывай формулу запаса там, где её физически нет (например, для
grid-ac/bus — это не стоковый ресурс). Обрабатывай только реальные стоки
(battery, fuel, water) и их резервные уровни.

## 3. Этап B4 — Resource Optimization Engine

Создай backend/app/modules/optimizer.py.

Дано: ObjectRuntimeState/ObjectConfig + ограничение (например, "сеть
отключена на N часов"). Нужно: упорядоченный план отключения
(shedding plan): список {consumer_id, action: "shed"|"restore",
priority_rank}, НЕ отключающий critical-потребителей (sheddable=false
уже защищено Pydantic — S-2), соблюдающий reserve_level как жёсткую
границу (S-5).

Это именно ПЛАН — отдельно от зафиксированной в B2 priority-allocation
логики digital_twin.py (которая решает, кто обслужен ФАКТИЧЕСКИ в
конкретный момент при нехватке энергии). План может планировать заранее,
сравнивать стратегии ("виртуальное сравнение стратегий" из
PROJECT_CONTEXT.md), и только явное подтверждение оператора
(POST /simulation/plan/save) записывает его в журнал — без изменения
состояния симулятора (S-4, уже обеспечено).

## 4. Правила

- Используй существующие app/modules/roles.py, state.py — не дублируй
  логику резолвинга ресурсов.
- ML (Isolation Forest, B6) не трогай — это следующая сессия.
- Не ломай существующие 73 теста (обновляй выборочно, если заменяешь
  реальную заглушку null → число — с обоснованием).
- Любое изменение contracts/openapi.json или моделей в
  backend/app/models/api.py — явно перечисли для frontend-разработчика.

## 5. После выполнения

Прогони тесты, проверь git diff на предмет выхода за рамки задачи,
закоммить, запушь в feature/backend, обнови docs/BACKEND_STATUS.md,
подготовь docs/BACKEND_NEXT.md для B5 (Rule-Based Anomaly Detector +
Event Journal + Maintenance reminders), подготовь сообщение для
frontend-разработчика. Не выполняй merge в main. Остановись.

Начинай B3.
```
