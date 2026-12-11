import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { ObjectDetail, ObjectSummary } from "../../types/api";

export default function AnalyticsPage() {
  const { objectId } = useParams<{ objectId: string }>();
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "uk";
  const navigate = useNavigate();
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [detail, setDetail] = useState<ObjectDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listObjects().then(setObjects).catch(() => {});
  }, []);

  useEffect(() => {
    if (!objectId) return;
    setDetail(null);
    api.getObject(objectId)
      .then(setDetail)
      .catch((e: Error) => setError(e.message));
  }, [objectId]);

  return (
    <div style={{ padding: "2rem", maxWidth: 1000, margin: "0 auto" }}>
      <h1>{t("analytics.title")}</h1>
      <div style={{ marginBottom: "1rem" }}>
        <select
          value={objectId ?? ""}
          onChange={(e) => navigate(`/analytics/${e.target.value}`)}
        >
          <option value="">— select object —</option>
          {objects.map((o) => (
            <option key={o.id} value={o.id}>{o.name[lang]}</option>
          ))}
        </select>
      </div>

      {error && <div style={{ color: "red" }}>{error}</div>}
      {!objectId && <p style={{ color: "#6b7280" }}>Select an object from the dropdown.</p>}
      {detail && (
        <div>
          <h2>{detail.name[lang]}</h2>
          <p style={{ color: "#6b7280" }}>{detail.description[lang]}</p>
          <h3>{t("analytics.resources")}</h3>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
                <th style={{ textAlign: "left", padding: "0.5rem" }}>Resource</th>
                <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("analytics.level")}</th>
                <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("analytics.capacity")}</th>
                <th style={{ textAlign: "left", padding: "0.5rem" }}>Trend</th>
                <th style={{ textAlign: "left", padding: "0.5rem" }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {detail.resources.map((r) => (
                <tr key={r.resource_id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "0.5rem" }}>{r.name[lang]}</td>
                  <td style={{ padding: "0.5rem" }}>{r.level} {r.unit}</td>
                  <td style={{ padding: "0.5rem" }}>{r.capacity !== null ? `${r.capacity} ${r.unit}` : "—"}</td>
                  <td style={{ padding: "0.5rem" }}>{r.trend}</td>
                  <td style={{ padding: "0.5rem" }}>{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {detail.timeseries.length === 0 && (
            <p style={{ color: "#6b7280", marginTop: "1rem" }}>
              Time series data will appear here once the simulator runs.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
