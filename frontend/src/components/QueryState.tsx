import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessageKey } from "../api/client";

interface Props {
  loading: boolean;
  error: unknown;
  hasData: boolean;
  onRetry?: () => void;
  children: ReactNode;
}

/**
 * Standard loading / error wrapper for query-driven sections.
 * Shows stale data with an inline error if a refresh fails.
 */
export default function QueryState({ loading, error, hasData, onRetry, children }: Props) {
  const { t } = useTranslation();
  const err = error ? errorMessageKey(error) : null;
  const errorBox = err && (
    <div className="notice notice--error" role="alert">
      <span>{t("common.error")}: {t(err.key, err.params ?? {})}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );

  if (!hasData) {
    if (errorBox) return errorBox;
    if (loading) return <p className="muted" role="status">{t("common.loading")}</p>;
  }
  return (
    <>
      {errorBox}
      {children}
    </>
  );
}
