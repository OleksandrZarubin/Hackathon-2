"""Unit tests for app/simulator.py's pure helpers (B5/B6 — speed_factor formula)."""
from __future__ import annotations

import pytest

from app.simulator import MIN_AUTO_INTERVAL_S, auto_interval_seconds


@pytest.mark.parametrize(
    ("speed_factor", "expected_seconds"),
    [
        (1, 60.0),  # x1 = real time
        (60, 1.0),  # x60 = one simulated minute per one real second
        (120, 0.5),  # x120 = two simulated minutes per one real second
        (360, 60.0 / 360.0),  # x360 fast-demo speed
    ],
)
def test_auto_interval_matches_the_confirmed_formula(speed_factor, expected_seconds):
    # Every shipped scenario uses step_seconds=60, so the formula reduces
    # to 60 / speed_factor exactly as docs/FRONTEND_API_HANDOFF.md states.
    assert auto_interval_seconds(60, speed_factor) == pytest.approx(expected_seconds)


def test_general_formula_scales_with_step_seconds_too():
    # real_interval_seconds = step_seconds / speed_factor, for a
    # hypothetical scenario that didn't use the standard 60s step.
    assert auto_interval_seconds(30, 60) == pytest.approx(0.5)
    assert auto_interval_seconds(120, 60) == pytest.approx(2.0)


def test_interval_is_floored_so_it_never_busy_loops():
    # An extreme speed_factor must not produce an interval below the
    # floor — this bounds how fast the auto-loop can ever spin,
    # regardless of what an operator asks for.
    assert auto_interval_seconds(60, 1_000_000) == pytest.approx(MIN_AUTO_INTERVAL_S)


def test_x360_is_comfortably_above_the_floor():
    """The brief explicitly asks for x360 fast-demo speed "if performance
    allows" — confirm it sits well above MIN_AUTO_INTERVAL_S, i.e. the
    auto-loop can actually sustain this rate rather than being silently
    clamped to something slower."""
    interval = auto_interval_seconds(60, 360)
    assert interval > MIN_AUTO_INTERVAL_S * 2
