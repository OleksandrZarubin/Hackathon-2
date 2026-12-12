/**
 * TelemetryChart — Recharts line chart for one chart section
 * (channels sharing a group and a unit → one y-axis, never two).
 *
 * - Series colours follow the palette order within the chart (validated
 *   adjacent pairs). Channel order comes from the API and is stable across
 *   polls, so a series keeps its colour.
 * - X axis: `simulation_minute` (contract 0.3.1: the chart's time axis).
 *   The tooltip and table also show the virtual clock from `ts` (real UNIX
 *   seconds of the virtual instant). `created_at` is audit-only, never used.
 * - Legend only with ≥ 2 series; tooltip + crosshair; data table view.
 */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatClock, formatNumber, formatQuantity, formatSimTime, unitLabel } from "../domain/format";
import { channelKey, isTelemetryKey, type ChartSection } from "../domain/quantities";
import { useSeriesColors } from "../hooks/useSeriesColors";
import { useLocalized } from "../i18n/localized";

interface Props {
  title: string;
  section: ChartSection;
  height?: number;
  /** Without the card frame, when the chart already sits in a card. */
  bare?: boolean;
  /** Simulation minutes to mark (alerts). */
  markers?: readonly number[];
}

/** `m` = simulation minute (x), `ts` = virtual instant (UNIX s). */
type Row = { m: number; ts: number } & Record<string, number>;

const TABLE_ROWS = 12;

export default function TelemetryChart({ title, section, height = 220, bare, markers = [] }: Props) {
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
    const byMinute = new Map<number, Row>();
    for (const c of section.channels) {
      const key = channelKey(c);
      for (const p of c.data) {
        const row = byMinute.get(p.simulation_minute) ?? ({ m: p.simulation_minute, ts: p.ts } as Row);
        row[key] = p.value;
        byMinute.set(p.simulation_minute, row);
      }
    }
    return [...byMinute.values()].sort((a, b) => a.m - b.m);
  }, [section]);
  const tsAt = useMemo(() => new Map(rows.map((r) => [r.m, r.ts])), [rows]);

  const unit = unitLabel(section.unit, t);
  const fmtValue = (v: number) => formatQuantity(v, section.unit, lang, t);
  const fmtTick = (m: number) => formatSimTime(m, t);
  const virtualClock = (ts: number | undefined) => (typeof ts === "number" ? formatClock(new Date(ts * 1000), lang, false) : t("common.notAvailable"));
  const fmtTime = (m: number) => t("charts.simTimeAtVirtual", { time: formatSimTime(m, t), clock: virtualClock(tsAt.get(m)) });

  if (rows.length === 0) {
    return (
      <figure className="chart chart--empty">
        <figcaption className="chart__title">{title}</figcaption>
        <p className="muted">{t("charts.noPoints")}</p>
      </figure>
    );
  }

  return (
    <figure className={`chart ${bare ? "chart--bare" : ""}`} aria-label={title}>
      <figcaption className="chart__title">
        {title} <span className="muted small">({unit})</span>
      </figcaption>
      <div className="chart__plot" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke={colors.grid} strokeDasharray="2 4" vertical={false} />
            <XAxis
              dataKey="m"
              type="number"
              domain={["dataMin", "dataMax"]}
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
            {markers.map((m) => (
              <ReferenceLine key={m} x={m} stroke={colors.axis} strokeDasharray="3 4" />
            ))}
            {series.length >= 2 && <Legend wrapperStyle={{ fontSize: 12, color: colors.text }} />}
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                type="monotone"
                stroke={colors.series[s.slot % colors.series.length]}
                strokeWidth={2}
                // Only the newest sample has a dot; CSS glides it to the next one.
                dot={({ key, cx, cy, index, stroke }) => (index === rows.length - 1 && cy != null ? <circle key={key} className="lead-dot" cx={cx} cy={cy} r={4} fill={stroke} stroke={colors.surface} strokeWidth={2} /> : <g key={key} />)}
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
              <th scope="col">{t("charts.simTime")}</th>
              <th scope="col">{t("charts.virtualClock")}</th>
              {series.map((s) => (
                <th scope="col" key={s.key}>
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(-TABLE_ROWS).map((r) => (
              <tr key={r.m}>
                <td>{formatSimTime(r.m, t)}</td>
                <td>{virtualClock(r.ts)}</td>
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
