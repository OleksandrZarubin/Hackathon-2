"""Isolation Forest training + evaluation (Phase B6).

Pure functions over in-memory feature matrices — no file I/O here (see
the `app/modules/ml/__init__.py` package docstring). The one place that
loads a config, generates a dataset, trains, evaluates, and WRITES the
resulting artifacts to disk is `backend/scripts/train_anomaly_detector.py`
— deliberately a standalone script, not something the live API calls on
a request path, per the brief's "обучение должно быть отдельным
воспроизводимым шагом" instruction.
"""
from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any

import numpy as np
from sklearn.ensemble import IsolationForest
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ..anomaly_rules import evaluate_sensor_rules
from ..roles import ObjectRoles
from .features import FEATURE_NAMES


def rows_to_matrix(rows: list[dict[str, float]]) -> np.ndarray:
    return np.array([[r[name] for name in FEATURE_NAMES] for r in rows], dtype=float)


@dataclass
class TrainResult:
    pipeline: Pipeline
    train_seconds: float
    threshold: float
    target_val_fpr: float
    n_train: int
    n_val: int


def fit_model(
    train_rows: list[dict[str, float]],
    val_rows: list[dict[str, float]],
    *,
    n_estimators: int = 200,
    contamination: str | float = "auto",
    random_state: int = 42,
    target_val_fpr: float = 0.02,
) -> TrainResult:
    """Fits `StandardScaler -> IsolationForest` on `train_rows` (normal
    telemetry only), then calibrates the anomaly-score threshold on
    `val_rows` (also normal-only) as the score percentile corresponding
    to `target_val_fpr`. This is the standard way to pick an operating
    threshold for an unsupervised detector when the validation split has
    no anomaly labels to compute a supervised F1 against — the final
    precision/recall/F1 honesty check happens separately, on the held-out
    TEST split, which does include real anomalous rows (see
    `evaluate_model` below)."""
    x_train = rows_to_matrix(train_rows)
    x_val = rows_to_matrix(val_rows)

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("iforest", IsolationForest(n_estimators=n_estimators, contamination=contamination, random_state=random_state)),
        ]
    )

    t0 = time.perf_counter()
    pipeline.fit(x_train)
    train_seconds = time.perf_counter() - t0

    val_scores = -pipeline.score_samples(x_val)  # higher = more anomalous (model.py's documented convention)
    threshold = float(np.quantile(val_scores, 1.0 - target_val_fpr))

    return TrainResult(
        pipeline=pipeline,
        train_seconds=train_seconds,
        threshold=threshold,
        target_val_fpr=target_val_fpr,
        n_train=len(train_rows),
        n_val=len(val_rows),
    )


@dataclass
class EvalResult:
    precision: float
    recall: float
    f1: float
    false_positive_rate: float
    confusion_matrix: dict[str, int]
    n_normal: int
    n_anomalous: int
    inference_seconds_per_sample: float

    def as_dict(self) -> dict[str, Any]:
        return {
            "precision": self.precision,
            "recall": self.recall,
            "f1": self.f1,
            "false_positive_rate": self.false_positive_rate,
            "confusion_matrix": self.confusion_matrix,
            "n_normal": self.n_normal,
            "n_anomalous": self.n_anomalous,
            "inference_seconds_per_sample": self.inference_seconds_per_sample,
        }


def _confusion(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, int]:
    return {
        "tp": int(np.sum((y_true == 1) & (y_pred == 1))),
        "fp": int(np.sum((y_true == 0) & (y_pred == 1))),
        "tn": int(np.sum((y_true == 0) & (y_pred == 0))),
        "fn": int(np.sum((y_true == 1) & (y_pred == 0))),
    }


def _precision_recall_f1(cm: dict[str, int]) -> tuple[float, float, float, float]:
    tp, fp, tn, fn = cm["tp"], cm["fp"], cm["tn"], cm["fn"]
    precision = tp / (tp + fp) if (tp + fp) else 0.0
    recall = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0
    return precision, recall, f1, fpr


def evaluate_model(
    pipeline: Pipeline,
    threshold: float,
    normal_rows: list[dict[str, float]],
    anomalous_rows: list[dict[str, float]],
) -> EvalResult:
    """Honest test-set metrics: `normal_rows` must be the TEST split (never
    seen during training/threshold calibration), `anomalous_rows` is the
    held-out anomalous evaluation set (scenario-fault rows and/or
    synthetic combination vectors — see dataset.py)."""
    x_normal = rows_to_matrix(normal_rows)
    x_anom = rows_to_matrix(anomalous_rows) if anomalous_rows else np.empty((0, len(FEATURE_NAMES)))
    x_all = np.vstack([x_normal, x_anom]) if len(x_anom) else x_normal
    y_true = np.array([0] * len(x_normal) + [1] * len(x_anom))

    t0 = time.perf_counter()
    scores = -pipeline.score_samples(x_all)
    inference_seconds_per_sample = (time.perf_counter() - t0) / max(1, len(x_all))

    y_pred = (scores >= threshold).astype(int)
    cm = _confusion(y_true, y_pred)
    precision, recall, f1, fpr = _precision_recall_f1(cm)

    return EvalResult(
        precision=precision,
        recall=recall,
        f1=f1,
        false_positive_rate=fpr,
        confusion_matrix=cm,
        n_normal=len(x_normal),
        n_anomalous=len(x_anom),
        inference_seconds_per_sample=inference_seconds_per_sample,
    )


def evaluate_rule_based(
    cfg: Any,
    roles: ObjectRoles,
    normal_raw_samples: list[dict[str, float]],
    anomalous_raw_samples: list[dict[str, float]],
) -> EvalResult:
    """The same test rows, scored by the deterministic rule-based detector
    instead (app/modules/anomaly_rules.py), for an honest side-by-side
    comparison (docs/ML_EVALUATION.md) — "anomalous" here means `any`
    sensor-range rule fires on that single sample (no cross-step
    edge-tracking; a bare per-sample binary classifier, same as how the
    IF model above is scored one row at a time)."""

    def _is_flagged(sample: dict[str, float]) -> bool:
        checks = evaluate_sensor_rules(cfg, roles, sample)
        return any(c.violating for c in checks)

    y_true = [0] * len(normal_raw_samples) + [1] * len(anomalous_raw_samples)
    t0 = time.perf_counter()
    y_pred = [int(_is_flagged(s)) for s in normal_raw_samples] + [int(_is_flagged(s)) for s in anomalous_raw_samples]
    total = len(normal_raw_samples) + len(anomalous_raw_samples)
    inference_seconds_per_sample = (time.perf_counter() - t0) / max(1, total)

    y_true_arr, y_pred_arr = np.array(y_true), np.array(y_pred)
    cm = _confusion(y_true_arr, y_pred_arr)
    precision, recall, f1, fpr = _precision_recall_f1(cm)

    return EvalResult(
        precision=precision,
        recall=recall,
        f1=f1,
        false_positive_rate=fpr,
        confusion_matrix=cm,
        n_normal=len(normal_raw_samples),
        n_anomalous=len(anomalous_raw_samples),
        inference_seconds_per_sample=inference_seconds_per_sample,
    )
