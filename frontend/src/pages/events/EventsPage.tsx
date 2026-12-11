import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { EventJournalEntry } from "../../types/api";

export default function EventsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as "en" | "uk";
  const [events, setEvents] = useState<EventJournalEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listEvents({ limit: 100 })
      .then(setEvents)
      .catch((e: Error) => setError(e.message));
  }, []);

  const severityColor = (s: string) =>
    s === "critical" ? "#ef4444" : s === "warning" ? "#f59e0b" : "#6b7280";

  return (
    <div style={{ padding: "2rem", maxWidth: 1000, margin: "0 auto" }}>
      <h1>{t("events.title")}</h1>
      {error && <div style={{ color: "red" }}>{error}</div>}
      {events.length === 0 ? (
        <p style={{ color: "#6b7280" }}>{t("events.noEvents")}</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "2px solid #e5e7eb" }}>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("events.severity")}</th>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("events.code")}</th>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("events.object")}</th>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>Message</th>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("events.raised")}</th>
              <th style={{ textAlign: "left", padding: "0.5rem" }}>{t("events.resolved")}</th>
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => (
              <tr key={ev.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                <td style={{ padding: "0.5rem", color: severityColor(ev.severity), fontWeight: 600 }}>
                  {t(`common.severity.${ev.severity}`)}
                </td>
                <td style={{ padding: "0.5rem", fontFamily: "monospace", fontSize: "0.8rem" }}>{ev.code}</td>
                <td style={{ padding: "0.5rem", fontFamily: "monospace", fontSize: "0.8rem" }}>{ev.object_id ?? "—"}</td>
                <td style={{ padding: "0.5rem" }}>{ev.message[lang]}</td>
                <td style={{ padding: "0.5rem", fontSize: "0.8rem" }}>{new Date(ev.raised_at).toLocaleString()}</td>
                <td style={{ padding: "0.5rem", fontSize: "0.8rem" }}>
                  {ev.resolved_at ? new Date(ev.resolved_at).toLocaleString() : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
