/** Standard Loading / Empty / Error states (shared by all query-driven views). */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessageKey } from "../api/errors";

export function LoadingState({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="state state--loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label ?? t("common.loading")}
    </div>
  );
}

export function EmptyState({ title, children }: { title?: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="state state--empty">
      <p>{title ?? t("common.noData")}</p>
      {children}
    </div>
  );
}

export function ErrorState({ error, onRetry, inline }: { error: unknown; onRetry?: () => void; inline?: boolean }) {
  const { t } = useTranslation();
  const { key, params } = errorMessageKey(error);
  return (
    <div className={`state state--error ${inline ? "state--inline" : ""}`} role="alert">
      <span>
        {t("common.error")}: {t(key, params ?? {})}
      </span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
