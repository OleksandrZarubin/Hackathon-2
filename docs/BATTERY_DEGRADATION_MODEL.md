# Battery Degradation Model

> **Status**: Simplified engineering model for simulation. Not suitable for production BMS.

## State Variables

| Variable | Symbol | Unit | Description |
|---|---|---|---|
| State of Charge | SoC | % | Remaining energy / nominal capacity |
| State of Health | SoH | % | Current capacity / original capacity |
| Cycle count | N | — | Full-equivalent charge cycles |

## SoC Update (per step)

```
ΔE = power_kw × Δt_h          # energy exchanged in step (kWh)

If charging (ΔE > 0):
    ΔSoC =  (ΔE × η_charge)   / (capacity_kwh × SoH/100) × 100

If discharging (ΔE < 0):
    ΔSoC =  (ΔE / η_discharge) / (capacity_kwh × SoH/100) × 100

SoC_new = clamp(SoC + ΔSoC, 0, 100)
```

**Default efficiencies** (overridden by `params`):
- LFP: η_charge = 0.96, η_discharge = 0.97
- Li-ion generic: η_charge = 0.95, η_discharge = 0.95

## SoH Degradation (calendar + cycle)

Simplified linear model — each **full equivalent cycle** (FEC) reduces SoH:

```
FEC_per_step = |ΔSoC| / 100 / 2     # half-cycle equivalents

SoH_new = SoH - FEC_per_step × k_cycle
```

**k_cycle** (SoH loss per FEC): 
- LFP: 0.00003 (≈ 3,000 full cycles to 90%)
- Li-ion: 0.00005

Calendar degradation (not implemented in MVP — documented for future).

## Constraints enforced by the model

| Constraint | Behaviour |
|---|---|
| SoC < reserve_level (20%) | Raises `battery.low_reserve` warning |
| SoC ≤ 0 | Battery offline, discharge blocked |
| SoH < 80% | Raises `battery.degraded` warning |
| Charge/discharge power > rated | Clamped to `max_charge_kw` / `max_discharge_kw` |

## Limitations

1. Single-cell equivalent model — no cell balancing, temperature effects on internal resistance, or calendar aging.
2. SoH affects only effective capacity, not C-rate limits.
3. No regenerative braking or partial-cycle weighting (Rainflow counting not implemented).
4. Efficiency is constant — real batteries have C-rate and temperature dependent efficiency.

These limitations are acceptable for a community-level simulation where the primary output is **hours of autonomy** rather than cell-level diagnostics.
