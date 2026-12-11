import { useTranslation } from "react-i18next";
import { resolveResourceKind } from "../domain/resources";
import { useLocalized } from "../i18n/localized";
import type { ResourceState, TimeSeriesChannel } from "../types/api";
import ResourceLevelBar from "./ResourceLevelBar";
import StatusBadge from "./StatusBadge";

interface Props {
  resource: ResourceState;
  /** Telemetry channels, used to infer the kind when the API does not send it. */
  channels?: readonly TimeSeriesChannel[];
}

const TREND_GLYPH = { rising: "↗", stable: "→", falling: "↘" } as const;

export default function ResourceCard({ resource: r, channels = [] }: Props) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const { kind, inferred } = resolveResourceKind(r, channels);
  const name = loc(r.name);

  return (
    <article className={`card resource-card resource-card--${r.status}`} data-kind={kind}>
      <header className="card__header">
        <div>
          <h3 className="card__title">{name}</h3>
          <span className="muted small" title={inferred ? t("resource.kindInferred") : undefined}>
            {t(`resourceKind.${kind}`)}
            {inferred && "*"}
          </span>
        </div>
        <StatusBadge status={r.status} />
      </header>
      <ResourceLevelBar level={r.level} capacity={r.capacity} unit={r.unit} status={r.status} reserve={r.reserve_level} label={name} />
      <p className="muted small">
        <span aria-hidden="true">{TREND_GLYPH[r.trend]} </span>
        {t("analytics.trend")}: {t(`common.trend.${r.trend}`)}
      </p>
    </article>
  );
}
