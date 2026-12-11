import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { ObjectSummary } from "../../types/api";

export default function DispatcherPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "uk";
  const [objects, setObjects] = useState<ObjectSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listObjects().then(setObjects).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <div style={{ padding: "2rem", color: "red" }}>{error}</div>;

  return (
    <div style={{ padding: "2rem", maxWidth: 900, margin: "0 auto" }}>
      <h1>{t("dispatcher.title")}</h1>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>ID</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.allObjects")}</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>Status</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.autonomy")}</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.alerts")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {objects.map((obj) => (
            <tr key={obj.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "0.5rem", fontFamily: "monospace", fontSize: "0.8rem" }}>{obj.id}</td>
              <td style={{ padding: "0.5rem" }}>{obj.name[lang]}</td>
              <td style={{ padding: "0.5rem" }}>{obj.status}</td>
              <td style={{ padding: "0.5rem" }}>{obj.autonomy_hours.value} {obj.autonomy_hours.unit}</td>
              <td style={{ padding: "0.5rem" }}>{obj.alerts}</td>
              <td style={{ padding: "0.5rem" }}>
                <Link to={`/analytics/${obj.id}`}>→</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
