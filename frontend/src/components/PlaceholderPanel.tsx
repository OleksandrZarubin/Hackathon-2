import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  title: string;
  /** Why it is empty, e.g. which backend module it waits for. */
  reason: string;
  children?: ReactNode;
}

/** Reserved slot for a future feature. Explicitly says nothing is computed yet. */
export default function PlaceholderPanel({ title, reason, children }: Props) {
  const { t } = useTranslation();
  return (
    <section className="card placeholder-panel" aria-label={title}>
      <h3 className="card__title">{title}</h3>
      <p className="placeholder-panel__badge">{t("placeholder.notYet")}</p>
      <p className="muted small">{reason}</p>
      {children}
    </section>
  );
}
