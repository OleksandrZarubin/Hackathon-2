/**
 * Isolation Forest anomaly score (ML, advisory only — safety rule 3).
 *
 * The backend model is still being implemented, so there is no contract
 * field yet. The panel renders the score only when a real number arrives
 * (today: the PROPOSED `ObjectDetail.anomaly_score`); otherwise loading or
 * unavailable. It never shows a placeholder number and never acts. The scale
 * and labels are not described until the B5/B6 contract defines them.
 */
import { useTranslation } from "react-i18next";
import { formatNumber } from "../domain/format";
import { useLocalized } from "../i18n/localized";
import { ErrorState } from "./states";

interface Props {
  score?: number | null;
  loading?: boolean;
  error?: unknown;
}

export default function AnomalyPanel({ score, loading, error }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const title = t("placeholder.anomaly.title");
  const valid = typeof score === "number" && Number.isFinite(score);
  return (
    <section className="card" aria-label={title} aria-busy={loading || undefined}>
      <h3 className="card__title">{title}</h3>
      {valid ? (
        <>
          <p className="hero-card__value" aria-label={t("placeholder.anomaly.score")}>
            {formatNumber(score, lang, 2)}
          </p>
        </>
      ) : loading ? (
        <p className="muted" role="status">
          {t("placeholder.anomaly.loading")}
        </p>
      ) : error ? (
        <ErrorState error={error} inline />
      ) : (
        <>
          <p>
            <strong>{t("common.unavailable")}</strong>
          </p>
          <p className="muted small">{t("placeholder.anomaly.reason")}</p>
        </>
      )}
      <p className="muted small">{t("placeholder.anomaly.advisory")}</p>
    </section>
  );
}
