import { useTranslation } from "react-i18next";
import { getApiMode } from "../api/client";
import { formatHours } from "../domain/format";
import { useLocalized } from "../i18n/localized";
import type { HealthStatus, Quantity } from "../types/api";

interface Props {
  autonomy: Quantity | null | undefined;
  size?: "sm" | "lg";
}

/** Thresholds for colouring only; the value itself comes from the API. */
function band(hours: number): HealthStatus {
  if (hours < 4) return "critical";
  if (hours < 12) return "degraded";
  return "ok";
}

/**
 * Autonomy forecast display. The source is always stated: in mock mode the
 * value is a demo estimate, never presented as a backend forecast.
 */
export default function AutonomyIndicator({ autonomy, size = "sm" }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const mock = getApiMode() === "mock";

  if (!autonomy || !Number.isFinite(autonomy.value)) {
    return (
      <div className={`autonomy autonomy--${size} autonomy--unknown`}>
        <span className="autonomy__label">{t("autonomy.label")}</span>
        <span className="autonomy__value">{t("common.unavailable")}</span>
        <span className="autonomy__source muted small">{t("autonomy.pendingReason")}</span>
      </div>
    );
  }
  const hours = autonomy.unit === "min" ? autonomy.value / 60 : autonomy.value;
  return (
    <div className={`autonomy autonomy--${size} autonomy--${band(hours)}`}>
      <span className="autonomy__label">{t("autonomy.label")}</span>
      <span className="autonomy__value">{formatHours(hours, lang, t)}</span>
      <span className="autonomy__source muted small">{mock ? t("autonomy.sourceMock") : t("autonomy.sourceApi")}</span>
    </div>
  );
}
