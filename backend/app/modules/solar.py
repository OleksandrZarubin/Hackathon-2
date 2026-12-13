"""Simplified solar generation profile.

This is a demonstration day/night curve, NOT a real irradiance model (no
sun position, no cloud data, no panel orientation). It exists so a
24h "normal day" scenario has daylight hours to show solar offsetting
load, and is clearly labeled as such everywhere it's used.

Output = rated_power_kw * daylight_factor(minute_of_day), where
daylight_factor is a half-sine bump between sunrise and sunset and 0
outside it.
"""
from __future__ import annotations

import math

SUNRISE_MINUTE = 6 * 60
SUNSET_MINUTE = 20 * 60


def solar_output_kw(rated_power_kw: float, sim_time_minutes: float) -> float:
    if rated_power_kw <= 0:
        return 0.0
    minute_of_day = sim_time_minutes % 1440.0
    if minute_of_day <= SUNRISE_MINUTE or minute_of_day >= SUNSET_MINUTE:
        return 0.0
    day_fraction = (minute_of_day - SUNRISE_MINUTE) / (SUNSET_MINUTE - SUNRISE_MINUTE)
    return rated_power_kw * math.sin(math.pi * day_fraction)
