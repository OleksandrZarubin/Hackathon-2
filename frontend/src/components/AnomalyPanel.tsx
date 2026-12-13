/**
 * Isolation Forest panel (GET /simulation/ml/status). ML is advisory only
 * (safety rule 3): the panel shows the score against the model's threshold
 * and its history; it never acts and never calls the score a probability.
 * Without a trained model, an active run or a compatible object it says so.
 */
import { useTranslation } from "react-i18next";
import { getCapabilities, api } from "../api/client";
import { formatNumber, formatSimTime } from "../domain/format";
import { POLL, useApiQuery } from "../hooks/useApiQuery";
import { useLocalized } from "../i18n/localized";
import type { MLModelStatusResponse, MLScoreHistoryPoint } from "../types/api";
import AnimatedNumber from "./AnimatedNumber";
import { ErrorState } from "./states";

const HISTORY = 120;

/** Loads the ML status while mounted; mock mode has no ML endpoint. */
export function LiveAnomalyPanel({ scope, active = true, compact }: { scope: string; active?: boolean; compact?: boolean }) {
  const caps = useApiQuery(getCapabilities, []);
  const ml = useApiQuery(() => api.getMlStatus(HISTORY), [scope], { pollMs: POLL.events, enabled: !!caps.data?.ml });
  // `active` false: the latest score belongs to another object, so it is not shown.
  return <AnomalyPanel status={active ? ml.data : null} loading={active && (caps.loading || ml.loading)} error={active ? ml.error : null} unsupported={caps.data?.ml === false} compact={compact} />;
}

interface Props {
  status?: MLModelStatusResponse | null;
  loading?: boolean;
  error?: unknown;
  /** Data source without an ML endpoint (mock). */
  unsupported?: boolean;
  /** Demo side panel: no card frame, meter and history on demand. */
  compact?: boolean;
}

const finite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

export default function AnomalyPanel({ status, loading, error, unsupported, compact }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const title = t("ml.title");

  const body = () => {
    if (unsupported) return <Unavailable text={t("ml.mockUnavailable")} />;
    if (!status) {
      if (error) return <ErrorState error={error} inline />;
      return loading ? (
        <p className="muted" role="status">
          {t("ml.loading")}
        </p>
      ) : (
        <Unavailable text={t("ml.idle")} />
      );
    }
    if (status.status === "not_trained") return <Unavailable text={t("ml.notTrained")} />;
    if (status.active_object_compatible === false) return <Unavailable text={t("ml.incompatible")} />;
    const { current_score: score, threshold } = status;
    if (!finite(score)) return <Unavailable text={t("ml.idle")} />;
    const unusual = !!status.current_is_anomaly;
    const last = status.score_history.findLast((p) => p.is_anomaly && finite(p.ts_minute));
    const history = (
      <>
        <div className={`ml-meter ${unusual ? "ml-meter--unusual" : ""}`} role="img" aria-label={`${t("ml.score")}: ${formatNumber(score, lang, 2)}`}>
          <span className="ml-meter__fill" style={{ "--v": clamp(score) } as React.CSSProperties} />
          {finite(threshold) && <span className="ml-meter__threshold" style={{ "--v": clamp(threshold) } as React.CSSProperties} />}
        </div>
        {finite(threshold) && (
          <p className="muted small">
            {t("ml.threshold")}: {formatNumber(threshold, lang, 2)}
            {last && ` · ${t("ml.lastDetection")}: ${t("ml.at", { time: formatSimTime(last.ts_minute!, t) })}`}
          </p>
        )}
        <ScoreHistory points={status.score_history} threshold={finite(threshold) ? threshold : null} />
      </>
    );
    return (
      <>
        <p className="row-between">
          <span className="muted">{t("ml.score")}</span>
          <span key={String(unusual)} className={`status-badge status-badge--${unusual ? "degraded" : "ok"} ${unusual ? "pulse-once" : ""}`}>
            <span aria-hidden="true">{unusual ? "!" : "✓"}</span> {t(unusual ? "ml.unusual" : "ml.typical")}
          </span>
        </p>
        <p className="hero-card__value">
          <AnimatedNumber value={score} format={(v) => formatNumber(v, lang, 2)} />
        </p>
        {compact ? (
          <>
            {finite(threshold) && (
              <p className="muted small">
                {t("ml.threshold")}: {formatNumber(threshold, lang, 2)}
              </p>
            )}
            <details>
              <summary>{t("workspace.details")}</summary>
              {history}
            </details>
          </>
        ) : (
          history
        )}
      </>
    );
  };

  return (
    <section className={compact ? "demo-section" : "card"} aria-label={title}>
      <h3 className={compact ? "demo-section__title" : "card__title"}>{title}</h3>
      {body()}
      <p className="muted small">{t("ml.advisory")}</p>
    </section>
  );
}

const clamp = (v: number) => Math.min(Math.max(v, 0), 1);

function Unavailable({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <>
      <p>
        <strong>{t("common.unavailable")}</strong>
      </p>
      <p className="muted small">{text}</p>
    </>
  );
}

/** Score line with the threshold; unusual samples are marked. Scaled to the data, so small changes stay visible. */
function ScoreHistory({ points, threshold }: { points: readonly MLScoreHistoryPoint[]; threshold: number | null }) {
  const { t } = useTranslation();
  const ok = points.filter((p) => finite(p.score));
  if (ok.length < 2) return null;
  const values = [...ok.map((p) => p.score), ...(threshold === null ? [] : [threshold])];
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const x = (i: number) => (i / (ok.length - 1)) * 100;
  const y = (v: number) => 92 - ((v - min) / span) * 84;
  const unusual = ok.filter((p) => p.is_anomaly).length;
  return (
    <svg className="ml-chart" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${t("ml.history")}. ${unusual ? `${t("ml.unusual")}: ${unusual}` : t("ml.noneDetected")}`}>
      {threshold !== null && <line className="ml-chart__threshold" x1="0" x2="100" y1={y(threshold)} y2={y(threshold)} />}
      <polyline className="ml-chart__line" points={ok.map((p, i) => `${x(i)},${y(p.score)}`).join(" ")} />
      {ok.map((p, i) => p.is_anomaly && <path key={i} className="ml-chart__dot" d={`M${x(i)},${y(p.score)}h0`} />)}
    </svg>
  );
}
