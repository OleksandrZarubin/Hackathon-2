/**
 * Resident Dashboard — public community status board.
 * Functional skeleton; design will be applied once mockups arrive.
 */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { getCommunityStatus } from "../../api/client";
import type { CommunityStatus, ObjectSummary } from "../../types/api";

function StatusBadge({ status }: { status: ObjectSummary["status"] }) {
  const { t } = useTranslation();
  const colors: Record<typeof status, string> = {
    ok: "#22c55e",
    degraded: "#f59e0b",
    critical: "#ef4444",
    offline: "#6b7280",
  };
  return (
    <span style={{ color: colors[status], fontWeight: 600 }}>
      {t(`common.status.${status}`)}
    </span>
  );
}

export default function ResidentPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "uk";
  const [data, setData] = useState<CommunityStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getCommunityStatus()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <div style={{ padding: "2rem", color: "red" }}>{t("common.error")}: {error}</div>;
  if (!data) return <div style={{ padding: "2rem" }}>{t("common.loading")}</div>;

  return (
    <div style={{ padding: "2rem", maxWidth: 900, margin: "0 auto" }}>
      <h1>{t("resident.title")}</h1>
      <p style={{ color: "#6b7280" }}>{t("resident.subtitle")}</p>

      <div style={{ display: "flex", gap: "2rem", margin: "1.5rem 0" }}>
        <div>
          <div style={{ fontSize: "2rem", fontWeight: 700 }}>{data.objects.length}</div>
          <div style={{ color: "#6b7280" }}>{t("resident.totalObjects")}</div>
        </div>
        <div>
          <div style={{ fontSize: "2rem", fontWeight: 700, color: "#ef4444" }}>{data.critical_count}</div>
          <div style={{ color: "#6b7280" }}>{t("resident.criticalAlerts")}</div>
        </div>
        <div>
          <div style={{ fontSize: "2rem", fontWeight: 700, color: "#f59e0b" }}>{data.degraded_count}</div>
          <div style={{ color: "#6b7280" }}>{t("resident.degraded")}</div>
        </div>
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.allObjects")}</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>Status</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.autonomy")}</th>
            <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("dispatcher.alerts")}</th>
          </tr>
        </thead>
        <tbody>
          {data.objects.map((obj) => (
            <tr key={obj.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
              <td style={{ padding: "0.5rem" }}>{obj.name[lang]}</td>
              <td style={{ padding: "0.5rem" }}><StatusBadge status={obj.status} /></td>
              <td style={{ padding: "0.5rem" }}>{obj.autonomy_hours.value} {obj.autonomy_hours.unit}</td>
              <td style={{ padding: "0.5rem" }}>{obj.alerts > 0 ? <span style={{ color: "#ef4444" }}>{obj.alerts}</span> : 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
