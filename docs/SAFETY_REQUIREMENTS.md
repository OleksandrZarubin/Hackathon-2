# SEAC — Safety Requirements

> This document defines the safety constraints that govern SEAC's simulation and decision logic.  
> All constraints are enforced deterministically. ML output never overrides these rules.

## S-1 — No Physical Actuation

**Requirement**: SEAC must not send commands to real electrical, hydraulic or mechanical systems.  
**Implementation**: No SCADA, Modbus, BACnet or actuator interfaces exist in the codebase.  
**Verification**: CI check — no imports of `pymodbus`, `bacpypes` or similar libraries.

## S-2 — Critical Consumers Are Never Auto-Shed

**Requirement**: Consumers with `priority: critical` must never be proposed for load-shedding by the optimizer.  
**Implementation**: `Consumer.sheddable` must be `false` when `priority == "critical"` (enforced by Pydantic validator).  
**Verification**: `test_critical_consumer_cannot_be_sheddable` in backend tests.

## S-3 — ML Is Advisory Only

**Requirement**: The Isolation Forest anomaly detector may only emit informational or warning journal entries. It must not change resource states, trigger scenario events, or modify the shedding plan.  
**Implementation**: The ML module returns a list of `AlertItem` with `severity ∈ {info, warning}`. It has no write access to `ObjectRegistry` or `SimulationEngine`.  
**Verification**: Code review. ML module must not import `registry` or `sim_engine`.

## S-4 — Operator Confirmation is Journaling Only

**Requirement**: When an operator saves a resource-saving plan, the action is recorded in the Event Journal. It does not change simulator state.  
**Implementation**: `POST /api/v1/simulation/plan/save` appends to the journal and returns a `SavedPlan`. The simulator ignores it unless the operator separately triggers "virtual plan execution" (Demo Control Panel).  
**Verification**: `test_simulation_start_stop_reset` verifies plan save does not alter `running` state.

## S-5 — Reserve Levels Must Be Respected

**Requirement**: The optimizer must not propose plans that allow any critical resource to drop below `reserve_level`.  
**Implementation**: `Resource.reserve_level` is passed to the Optimization Engine as a hard lower bound.  
**Verification**: Unit tests for Optimization Engine (Developer 1 to add in Phase 3).

## S-6 — Dependency Cycles Forbidden

**Requirement**: A circular chain of `requires` dependencies cannot be loaded.  
**Implementation**: `ObjectConfig` validator runs DFS cycle detection on `requires` edges.  
**Verification**: Pydantic validation test suite.

## S-7 — Model Limitation Disclosure

**Requirement**: All simulation models must have documented limitations visible to users.  
**Implementation**: `docs/BATTERY_DEGRADATION_MODEL.md` and `docs/ARCHITECTURE.md` document model simplifications. The UI must display a disclaimer on the Demo Control Panel.  
**Current status**: Documentation present. UI disclaimer — pending (Developer 2, Phase 2).
