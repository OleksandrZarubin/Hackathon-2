import { useTranslation } from "react-i18next";
import { formatQuantity } from "../domain/format";
import { useLocalized } from "../i18n/localized";
import type { HealthStatus } from "../types/api";

interface Props {
  level: number;
  capacity: number | null;
  unit: string;
  status: HealthStatus;
  reserve?: number | null;
  /** Accessible name, e.g. the resource name. */
  label: string;
  compact?: boolean;
}

/**
 * Level-of-capacity meter with an optional reserve marker. Resources without
 * a capacity (e.g. grid power) show the value only — no fake percentage.
 */
export default function ResourceLevelBar({ level, capacity, unit, status, reserve, label, compact }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const value = formatQuantity(level, unit, lang, t);

  if (capacity === null || capacity <= 0) {
    return (
      <div className={`level-bar level-bar--nocap ${compact ? "level-bar--compact" : ""}`}>
        <span className="level-bar__value">{value}</span>
      </div>
    );
  }
  const pct = Math.min(Math.max((level / capacity) * 100, 0), 100);
  const reservePct = reserve != null ? Math.min(Math.max((reserve / capacity) * 100, 0), 100) : null;

  return (
    <div className={`level-bar ${compact ? "level-bar--compact" : ""}`}>
      <div
        className="level-bar__track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={level}
        aria-valuetext={t("resource.levelOf", { value, capacity: formatQuantity(capacity, unit, lang, t), percent: Math.round(pct) })}
      >
        <div className={`level-bar__fill level-bar__fill--${status}`} style={{ width: `${pct}%` }} />
        {reservePct !== null && <div className="level-bar__reserve" style={{ left: `${reservePct}%` }} title={t("resource.reserve")} />}
      </div>
      {!compact && (
        <span className="level-bar__value">
          {value} / {formatQuantity(capacity, unit, lang, t)} · {Math.round(pct)}%
        </span>
      )}
    </div>
  );
}
