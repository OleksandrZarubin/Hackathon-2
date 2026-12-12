"""Isolation Forest model wrapper — load + score only (Phase B6).

S-3 / ADR-003: this class never imports `app.registry`/`app.simulator`,
never writes to any shared simulation state, and `score()` can only ever
produce an advisory result the caller may turn into an
`AlertItem(severity="info")` — never "critical", never something that
blocks a step or changes the plan. If no trained model artifact exists on
disk, `status` is "not_trained" and `score()` always returns `None`; the
caller (`digital_twin.py`) treats that exactly like "skip ML scoring, the
rule-based detector keeps running regardless" (the brief's explicit
requirement).

## Anomaly score direction (documented per the brief's instruction)

**Higher score = more anomalous.** This is the OPPOSITE of scikit-learn's
own `IsolationForest.score_samples()`, where a lower (more negative)
value means more abnormal — we negate it exactly once, right here, so
every consumer of this class (the live step, the API, the docs) agrees
on one direction. The anomaly score is NOT a probability of failure — it
is an unsupervised outlier score with no calibrated relationship to
real-world failure likelihood; `docs/ML_MODEL.md` repeats this explicitly
because it is the single easiest thing to misread this feature as.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from ...models.object_config import ObjectConfig
from ..roles import ObjectRoles
from .features import (
    ObjectNormalizers,
    build_normalizers,
    extract_features,
    is_compatible,
)

logger = logging.getLogger(__name__)

# backend/app/modules/ml/model.py -> parents[4] is the repo root.
REPO_ROOT = Path(__file__).resolve().parents[4]
MODEL_DIR = REPO_ROOT / "data" / "ml" / "model"
MODEL_PATH = MODEL_DIR / "isolation_forest.joblib"
METADATA_PATH = MODEL_DIR / "model_metadata.json"

_SCORE_HISTORY_MAX = 5000  # bounded ring buffer — this is a live-demo convenience, not the Event Journal


@dataclass(frozen=True)
class ScoreResult:
    score: float
    threshold: float
    is_anomaly: bool
    feature_vector: dict[str, float]


@dataclass
class MLModelMetadata:
    version: str
    trained_at: str
    feature_names: list[str]
    threshold: float
    training_dataset: dict[str, Any]
    evaluation: dict[str, Any]


class MLAnomalyDetector:
    def __init__(self) -> None:
        self._model = None  # a fitted sklearn Pipeline(StandardScaler, IsolationForest), or None
        self._metadata: MLModelMetadata | None = None
        self._load_error: str | None = None
        self._score_history: list[dict[str, Any]] = []
        self._normalizers_cache: dict[str, ObjectNormalizers] = {}
        self._load()

    def _load(self) -> None:
        import joblib  # local import: keep the (heavier) sklearn/joblib import cost off the hot path

        if not MODEL_PATH.exists() or not METADATA_PATH.exists():
            self._load_error = (
                "no trained model found — run `backend/scripts/train_anomaly_detector.py` once to "
                "generate the dataset and train it (see docs/ML_MODEL.md)"
            )
            return
        try:
            model = joblib.load(MODEL_PATH)
            raw = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
            self._metadata = MLModelMetadata(
                version=raw["version"],
                trained_at=raw["trained_at"],
                feature_names=raw["feature_names"],
                threshold=raw["threshold"],
                training_dataset=raw["training_dataset"],
                evaluation=raw["evaluation"],
            )
            self._model = model
        except Exception as exc:
            # A bad artifact must degrade, never crash the API/sim.
            logger.exception("failed to load ML model artifacts from %s", MODEL_DIR)
            self._model = None
            self._metadata = None
            self._load_error = f"failed to load model artifacts: {exc}"

    def reload(self) -> None:
        """Re-read the artifacts from disk — used by tests and by an
        operator who just (re)ran the training script without restarting
        the server."""
        self._model = None
        self._metadata = None
        self._load_error = None
        self._load()

    @property
    def status(self) -> str:
        return "ready" if self._model is not None and self._metadata is not None else "not_trained"

    @property
    def load_error(self) -> str | None:
        return self._load_error

    @property
    def metadata(self) -> MLModelMetadata | None:
        return self._metadata

    def score_history(self, *, limit: int = 500, object_id: str | None = None) -> list[dict[str, Any]]:
        entries = self._score_history
        if object_id is not None:
            entries = [e for e in entries if e.get("object_id") == object_id]
        return entries[-limit:]

    def score(
        self,
        cfg: ObjectConfig,
        roles: ObjectRoles,
        sample: dict[str, float],
        prev_sample: dict[str, float] | None,
        *,
        simulation_run_id: str | None = None,
    ) -> ScoreResult | None:
        """Returns None — never a fabricated score — if the model isn't
        loaded, the object's resolved roles don't match this model's
        feature-set assumptions (`features.is_compatible`), or the
        telemetry sample is missing a channel the features need."""
        if self._model is None or self._metadata is None:
            return None
        if not is_compatible(roles):
            return None
        norm = self._normalizers_for(cfg, roles)
        feats = extract_features(norm, sample, prev_sample)
        if feats is None:
            return None

        x = np.array([[feats[name] for name in self._metadata.feature_names]])
        raw_score = -float(self._model.score_samples(x)[0])  # see module docstring: higher = more anomalous
        is_anomaly = raw_score >= self._metadata.threshold
        result = ScoreResult(score=raw_score, threshold=self._metadata.threshold, is_anomaly=is_anomaly, feature_vector=feats)

        self._score_history.append(
            {
                "object_id": cfg.id,
                "simulation_run_id": simulation_run_id,
                "ts_minute": sample.get("ts_minute"),
                "score": raw_score,
                "is_anomaly": is_anomaly,
            }
        )
        if len(self._score_history) > _SCORE_HISTORY_MAX:
            self._score_history = self._score_history[-_SCORE_HISTORY_MAX:]
        return result

    def _normalizers_for(self, cfg: ObjectConfig, roles: ObjectRoles) -> ObjectNormalizers:
        cached = self._normalizers_cache.get(cfg.id)
        if cached is None:
            cached = build_normalizers(cfg, roles)
            self._normalizers_cache[cfg.id] = cached
        return cached


ml_detector = MLAnomalyDetector()
