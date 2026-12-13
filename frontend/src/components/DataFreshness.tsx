import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatClock } from "../domain/format";
import { useLocalized } from "../i18n/localized";

interface Props {
  updatedAt: Date | null;
  isStale: boolean;
  /** Expected refresh interval; data older than 3× is flagged as outdated. */
  pollMs?: number;
}

/** "Updated 12:00:05" + an outdated warning when refreshes fail or stall. */
export default function DataFreshness({ updatedAt, isStale, pollMs }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!pollMs) return;
    const id = setInterval(() => setNow(Date.now()), Math.max(pollMs, 1000));
    return () => clearInterval(id);
  }, [pollMs]);

  if (!updatedAt) return null;
  const tooOld = pollMs !== undefined && now - updatedAt.getTime() > pollMs * 3 + 1000;
  const outdated = isStale || tooOld;
  return (
    <p className={`freshness ${outdated ? "freshness--stale" : ""}`} role={outdated ? "status" : undefined}>
      {t("common.lastUpdated", { time: formatClock(updatedAt, lang) })}
      {outdated && <strong className="freshness__warning"> · {t("common.outdated")}</strong>}
    </p>
  );
}
