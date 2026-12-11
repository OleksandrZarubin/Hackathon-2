/**
 * TelemetryChart — Recharts line chart for one chart section
 * (channels sharing a quantity group and a unit → one y-axis, never two).
 *
 * - Series colour follows the channel (resource + quantity), so a series
 *   keeps its colour across polls and two quantities of one resource differ.
 * - Legend only with ≥ 2 series; tooltip + crosshair; data table view.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatClock, formatNumber, formatQuantity, unitLabel } from "../domain/format";
import { channelKey, quantityKey, type ChartSection } from "../domain/quantities";
import { useSeriesColors } from "../hooks/useSeriesColors";
import { useLocalized } from "../i18n/localized";
import type { LocalizedText } from "../types/api";

interface Props {
  title: string;
  section: ChartSection;
  /** resource_id → display name */
  resourceNames: Record<string, LocalizedText>;
  /** `${resource_id}|${quantity}` → stable colour slot (see channelKey) */
  colorSlots: Record<string, number>;
  height?: number;
}

type Row = { ts: number } & Record<string, number>;

const TABLE_ROWS = 12;

export default function TelemetryChart({ title, section, resourceNames, colorSlots, height = 220 }: Props) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  const colors = useSeriesColors();

  const series = useMemo(() => {
    const multiQuantity = new Set(section.channels.map((c) => c.quantity)).size > 1;
    return section.channels.map((c) => {
      const qk = quantityKey(c.quantity);
      const qLabel = qk ? t(`quantity.${qk}` as "quantity.electricity_power") : c.quantity;
      const rName = loc(resourceNames[c.resource_id]) || c.resource_id;
      return {
        key: `${c.resource_id}|${c.quantity}`,
        name: multiQuantity ? `${rName} · ${qLabel}` : rName,
        slot: colorSlots[channelKey(c)] ?? 0,
      };
    });
  }, [section, resourceNames, colorSlots, loc, t]);

  const rows = useMemo(() => {
    const byTs = new Map<number, Row>();
    for (const c of section.channels) {
      const key = `${c.resource_id}|${c.quantity}`;
      for (const p of c.data) {
        const row = byTs.get(p.ts) ?? ({ ts: p.ts } as Row);
        row[key] = p.value;
        byTs.set(p.ts, row);
      }
    }
    return [...byTs.values()].sort((a, b) => a.ts - b.ts);
  }, [section]);

  const unit = unitLabel(section.unit, t);
  const fmtValue = (v: number) => formatQuantity(v, section.unit, lang, t);

  if (rows.length === 0) {
    return (
      <figure className="chart chart--empty">
        <figcaption className="chart__title">{title}</figcaption>
        <p className="muted">{t("charts.noPoints")}</p>
      </figure>
    );
  }

  return (
    <figure className="chart" aria-label={title}>
      <figcaption className="chart__title">
        {title} <span className="muted small">({unit})</span>
      </figcaption>
      <div className="chart__plot" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="ts"
              type="number"
              domain={["dataMin", "dataMax"]}
              scale="time"
              tickFormatter={(v: number) => formatClock(v, lang, false)}
              stroke={colors.axis}
              tick={{ fontSize: 12, fill: colors.text }}
              minTickGap={32}
            />
            <YAxis width={56} stroke={colors.axis} tick={{ fontSize: 12, fill: colors.text }} tickFormatter={(v: number) => formatNumber(v, lang)} />
            <Tooltip
              labelFormatter={(v) => formatClock(Number(v), lang)}
              formatter={(v) => fmtValue(Number(v))}
              contentStyle={{ background: colors.surface, borderColor: colors.grid, color: colors.text }}
            />
            {series.length >= 2 && <Legend wrapperStyle={{ fontSize: 12, color: colors.text }} />}
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                type="monotone"
                stroke={colors.series[s.slot % colors.series.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="chart__table">
        <summary>{t("charts.showTable")}</summary>
        <table className="table table--compact">
          <caption className="visually-hidden">{title}</caption>
          <thead>
            <tr>
              <th scope="col">{t("charts.time")}</th>
              {series.map((s) => (
                <th scope="col" key={s.key}>
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(-TABLE_ROWS).map((r) => (
              <tr key={r.ts}>
                <td>{formatClock(r.ts, lang)}</td>
                {series.map((s) => (
                  <td key={s.key}>{r[s.key] !== undefined ? fmtValue(r[s.key]) : t("common.notAvailable")}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
