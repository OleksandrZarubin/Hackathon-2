"""Explicit unit conversions used across the physics modules.

Every physics function takes `dt_hours` (and sometimes `dt_seconds`)
explicitly rather than a bare "dt" — this file is the one place a step
duration is converted between units, so kW/kWh/L-per-day/etc. never get
silently mixed up.
"""
from __future__ import annotations


def dt_hours(step_seconds: float) -> float:
    """Step duration in hours, for kW <-> kWh integration."""
    return step_seconds / 3600.0


def l_per_day_to_l_per_step(rate_l_per_day: float, step_seconds: float) -> float:
    return rate_l_per_day * (step_seconds / 86400.0)


def l_per_hour_to_l_per_step(rate_l_per_hour: float, step_seconds: float) -> float:
    return rate_l_per_hour * (step_seconds / 3600.0)


def l_per_min_to_l_per_step(rate_l_per_min: float, step_seconds: float) -> float:
    return rate_l_per_min * (step_seconds / 60.0)
