"""Isolation Forest ML anomaly detector (Phase B6).

S-3 / ADR-003 (ML is advisory only) applies to this entire package: no
module under `app/modules/ml/` imports `app.registry` or `app.simulator`
(the live object registry / simulation engine singletons), writes to any
shared mutable state, or returns anything stronger than
`severity in {info, warning}`. Everything here is either a pure function
(`features.py`, `dataset.py`, `train.py`) or a read-only, lazily-loaded
model wrapper (`model.py`) that the caller (`app/modules/digital_twin.py`)
explicitly chooses to consult each step — the ML module itself never
reaches into the simulation on its own.
"""
from __future__ import annotations

from .model import MLAnomalyDetector, ml_detector

__all__ = ["MLAnomalyDetector", "ml_detector"]
