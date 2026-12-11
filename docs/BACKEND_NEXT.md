# Backend Next Session — B5/B6: Rule-Based Anomaly Detection & Isolation Forest

> Prepared at the end of the B3/B4 (Autonomy Forecast & Resource
> Optimization) session. Copy the prompt below to start the next session
> on branch `feature/backend`.

## What B3/B4 left you

- `backend/app/modules/forecast.py`, `optimizer.py`, `strategies.py` —
  Autonomy Forecast Engine, Resource Optimization Engine, Strategy
  Comparison. 106 backend tests pass.
- `DigitalTwin.fork()` is the one place a forecast/what-if run is
  isolated from the live twin (deep-copied state, fresh RNG). If B5's
  anomaly detector or B6's Isolation Forest need to evaluate telemetry
  without touching the live sim, this is the pattern to reuse — don't
  invent a second one.
- `ObjectRuntimeState.service_availability` (equipment_id → powered this
  step) and `ObjectRuntimeState.resource_levels`/`prev_resource_levels`
  already exist — the per-step telemetry sample
  (`ObjectRuntimeState.telemetry`, with small seeded/reproducible sensor
  noise on voltage/current) is what B6's Isolation Forest should train
  on; don't build a second telemetry pipeline.
- `app/event_messages.py` is the one place event codes get bilingual
  text — add new anomaly codes there, don't inline strings elsewhere.
- The auto-advance loop (`app/simulator.py`) now runs real-time stepping;
  B5's detector should run *inside* `digital_twin.py`'s step (or be
  called right after it, from the same place `step_and_journal()` already
  journals physics events) so it sees every step, auto-advanced or
  manual, exactly once — not bolted onto only one of the two call paths.
- `app/security.py`'s `require_demo_token` gates mutating endpoints only
  — B5/B6 shouldn't need new mutating endpoints beyond maybe a "train
  model" trigger, which should also be gated the same way.
- `configs/scenarios/prolonged-outage.json` and the existing demo fixture
  are good sources of both normal and anomalous telemetry for B6 — see
  `docs/EXPERIMENT_RESULTS.md` for what "normal" vs. "deficit" looks like
  in the numbers.

## Prompt for the next session

```
# SEAC — B5/B6: RULE-BASED ANOMALY DETECTION & ISOLATION FOREST

Продолжаем SEAC для INTITA Hackathon 2026 (презентация 13 декабря).

Работай исключительно в ветке feature/backend. Не редактируй frontend/ и
материалы дизайнера. Контракты — по согласованию, с явным списком
изменений для frontend-разработчика.

## 1. Перед началом изучи

- CLAUDE.md, docs/PROJECT_CONTEXT.md, docs/ARCHITECTURE.md,
  docs/SAFETY_REQUIREMENTS.md (особенно S-3: ML — только рекомендательный),
  docs/DECISIONS.md (ADR-003, ADR-008), docs/BACKEND_STATUS.md,
  docs/BACKEND_NEXT.md (этот файл), docs/EXPERIMENT_RESULTS.md
- backend/app/modules/ целиком — особенно state.py, digital_twin.py,
  forecast.py (DigitalTwin.fork() — паттерн изоляции для B6)
- backend/app/event_messages.py, backend/app/journal.py

Независимый аудит подтвердил: 106 backend-тестов проходят после B3/B4.

## 2. Этап B5 — Rule-Based Anomaly Detector

Создай backend/app/modules/anomaly_rules.py.

Используй Sensor.normal_min/normal_max из ObjectConfig (уже валидируются
Pydantic — см. object_config.py). На каждом шаге симуляции сопоставляй
текущее значение величины, которую датчик наблюдает (Sensor.quantity,
Sensor.source), с нормальным диапазоном.

Severity:
- warning — выход за normal_min/normal_max.
- critical — для порогов безопасности по виду ресурса (задокументируй,
  какие именно пороги и почему — не изобретай без основания; если для
  demo_school_a1 нет явных critical-порогов за пределами normal_min/max,
  используй reserve_level ресурса как единственный обоснованный
  critical-порог и явно укажи это как решение).

Не дублируй события, которые уже генерирует digital_twin.py
(battery.low_reserve, water.low_reserve, fuel.critically_low и т.д.) —
где физический модуль уже покрывает условие, anomaly_rules.py не должен
создавать параллельный, расходящийся сигнал по той же причине. Если
хочешь унифицировать — обсуди замену старых edge-triggered проверок в
digital_twin.py на вызов этого нового модуля вместо дублирования, но не
переписывай физику без необходимости.

Интегрируй вызов в DigitalTwin.step() (или сразу после него в одном
общем месте — см. "What B3/B4 left you" выше про auto-loop) так, чтобы
анализ срабатывал на каждом шаге ровно один раз, независимо от
ручного/автоматического режима.

## 3. Этап B6 — Isolation Forest (ML, только рекомендательный — S-3)

Создай backend/app/modules/ml/ (или anomaly_ml.py — на твоё решение,
задокументируй).

Жёсткое ограничение (S-3, ADR-003): ML-модуль НЕ ИМЕЕТ права импортировать
registry или sim_engine, не изменяет состояние, не блокирует ничего.
Выход — только AlertItem с severity ∈ {info, warning}, никогда critical.

1. Генерация синтетического датасета "нормального дня": используй
   существующий normal-day сценарий, запусти digital twin (через
   DigitalTwin.fork() или отдельный экземпляр — не трогай живую
   симуляцию) на N повторов с разными seed, собери telemetry (уже
   содержит воспроизводимый шум по voltage/current — используй его).
2. Обучи sklearn.ensemble.IsolationForest на этом датасете (фичи —
   перечисли явно и обоснуй выбор).
3. Оценка модели: раздели на train/test, посчитай honest-метрики
   (contamination rate, score distribution) — не утверждай точность без
   реального расчёта. Задокументируй ограничения модели (docs уже
   требуют: "All simulation models must have documented limitations" —
   ADR-008 уже фиксирует общее ограничение, добавь специфику).
4. На каждом шаге живой симуляции — скоринг текущего вектора телеметрии,
   порог → AlertItem(severity=info). Не обучай модель на лету из живых
   данных живой симуляции без явного основания (риск data leakage/
   нестабильности демо) — обучение должно быть отдельным, воспроизводимым
   шагом (скрипт или вызов API с понятным статусом "модель не обучена" до
   первого запуска).

## 4. Event Journal → AlertItem

Проверь, что путь ML-алертов до frontend согласован с уже существующим
AlertItem (backend/app/models/api.py) и GET /api/v1/objects/{id}/alerts
(сейчас — стаб, возвращает []). Это может быть первая сессия, где этот
endpoint становится реальным — учти оба источника (rule-based + ML) без
дублирования.

## 5. Правила

- Не трогай forecast.py/optimizer.py/strategies.py без необходимости —
  они закончены и протестированы.
- Не ломай существующие 106 тестов.
- Любое изменение contracts/openapi.json или моделей в
  backend/app/models/api.py — явно перечисли для frontend-разработчика.
- SQLite-персистентность журнала — если возьмёшься, явно обозначь как
  отдельную подзадачу с её собственными тестами миграции данных; не
  обязательна для B5/B6, но давно отложена (см. BACKEND_STATUS.md).

## 6. После выполнения

Прогони тесты, проверь git diff на предмет выхода за рамки задачи,
закоммить, запушь в feature/backend, обнови docs/BACKEND_STATUS.md,
подготовь docs/BACKEND_NEXT.md для оставшихся задач (SQLite-персистентность,
многоэтапные/динамические планы отключения, что ещё останется).
Подготовь сообщение для frontend-разработчика. Не выполняй merge в main.
Остановись.

Начинай B5.
```
