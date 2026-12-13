"""Synthetic outdoor temperature profile.

Object configs name a real `outdoor_profile` (e.g. "ukraine_central_annual")
meant to be read from a climate dataset in `data/` — that dataset does not
exist yet (building it is out of scope for this session). Until it does,
this generates a deterministic daily sinusoid around a fixed illustrative
winter baseline, purely so the Thermal Model has *some* outdoor
temperature to react to. This is NOT real weather data for any location
or date, and must not be read as such.
"""
from __future__ import annotations

import math

_BASELINE_C = -2.0
_DAILY_SWING_C = 4.0
_PEAK_MINUTE = 14 * 60


def synthetic_outdoor_temp_c(sim_time_minutes: float) -> float:
    minute_of_day = sim_time_minutes % 1440.0
    phase = 2 * math.pi * (minute_of_day - _PEAK_MINUTE) / 1440.0
    return _BASELINE_C + _DAILY_SWING_C * math.cos(phase)
