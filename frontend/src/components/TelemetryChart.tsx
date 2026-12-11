/**
 * TelemetryChart — Recharts line chart for one chart section
 * (channels sharing a group and a unit → one y-axis, never two).
 *
 * - Series colours follow the palette order within the chart (validated
 *   adjacent pairs). Channel order comes from the API and is stable across
 *   polls, so a series keeps its colour.
 * - X axis: wall-clock time (contract: epoch seconds) or simulated time
 *   since scenario start (backend B2 sends simulated minutes).
 * - Legend only with ≥ 2 series; tooltip + crosshair; data table view.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatClock, formatNumber, formatQuantity, formatSimTime, unitLabel } from "../domain/format";
import { channelKey, isTelemetryKey, type ChartSection, type TimeBase } from "../domain/quantities";
import { useSeriesColors } from "../hooks/useSeriesColors";
import { useLocalized } from "../i18n/localized";

interface Props {
  title: string;
  section: ChartSection;
  timeBase: TimeBase;
  height?: number;
}

type Row = { ts: number } & Record<string, number>;

const TABLE_ROWS = 12;

export default function TelemetryChart({ title, section, timeBase, height = 220 }: Props) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const colors = useSeriesColors();

  const series = useMemo(
    () =>
      section.channels.map((c, slot) => {
        const label = isTelemetryKey(c.quantity) ? t(`telemetry.${c.quantity}`) : c.quantity;
        const name = c.resource_id === c.quantity ? label : `${c.resource_id} · ${label}`;
        return { key: channelKey(c), name, slot };
      }),
    [section, t],
  );

  const rows = useMemo(() => {
    const byTs = new Map<number, Row>();
    for (const c of section.channels) {
      const key = channelKey(c);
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
  const fmtTick = (v: number) => (timeBase === "simMinutes" ? formatSimTime(v, t) : formatClock(v, lang, false));
  const fmtTime = (v: number) => (timeBase === "simMinutes" ? t("charts.simTimeAt", { time: formatSimTime(v, t) }) : formatClock(v, lang));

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
              scale={timeBase === "epoch" ? "time" : "linear"}
              tickFormatter={fmtTick}
              stroke={colors.axis}
              tick={{ fontSize: 12, fill: colors.text }}
              minTickGap={32}
            />
            <YAxis width={56} stroke={colors.axis} tick={{ fontSize: 12, fill: colors.text }} tickFormatter={(v: number) => formatNumber(v, lang)} />
            <Tooltip
              labelFormatter={(v) => fmtTime(Number(v))}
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
              <th scope="col">{timeBase === "simMinutes" ? t("charts.simTime") : t("charts.time")}</th>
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
                <td>{timeBase === "simMinutes" ? formatSimTime(r.ts, t) : formatClock(r.ts, lang)}</td>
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
