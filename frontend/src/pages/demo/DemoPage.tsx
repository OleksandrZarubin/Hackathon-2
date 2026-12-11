import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import type { SimulationStatus } from "../../types/api";
import scenarios from "../../mocks/simulation.json";

export default function DemoPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SimulationStatus | null>(null);
  const [selectedScenario, setSelectedScenario] = useState("normal-day");
  const lang = "en" as "en" | "uk";

  const refresh = () => api.simulationStatus().then(setStatus).catch(() => {});

  useEffect(() => { refresh(); }, []);

  const handleStart = async () => { await api.startSimulation(selectedScenario); refresh(); };
  const handleStop = async () => { await api.stopSimulation(); refresh(); };
  const handleReset = async () => { await api.resetSimulation(); refresh(); };
  const handleStep = async () => { await api.stepSimulation(); refresh(); };

  return (
    <div style={{ padding: "2rem", maxWidth: 700, margin: "0 auto" }}>
      <h1>{t("demo.title")}</h1>

      <div style={{ marginBottom: "1.5rem" }}>
        <label><strong>{t("demo.scenario")}: </strong></label>
        <select value={selectedScenario} onChange={(e) => setSelectedScenario(e.target.value)}>
          {scenarios.scenarios.map((s) => (
            <option key={s.id} value={s.id}>{s.name[lang]} — {s.description[lang]}</option>
          ))}
        </select>
      </div>

      <div style={{ display: "flex", gap: "0.75rem", marginBottom: "2rem" }}>
        <button onClick={handleStart}>{t("demo.start")}</button>
        <button onClick={handleStop}>{t("demo.stop")}</button>
        <button onClick={handleStep}>{t("demo.step")}</button>
        <button onClick={handleReset}>{t("demo.reset")}</button>
      </div>

      {status && (
        <table style={{ borderCollapse: "collapse" }}>
          <tbody>
            <tr>
              <td style={{ padding: "0.4rem 1rem 0.4rem 0", color: "#6b7280" }}>State</td>
              <td style={{ fontWeight: 600, color: status.running ? "#22c55e" : "#6b7280" }}>
                {status.running ? t("demo.running") : t("demo.stopped")}
              </td>
            </tr>
            <tr>
              <td style={{ padding: "0.4rem 1rem 0.4rem 0", color: "#6b7280" }}>Scenario</td>
              <td style={{ fontFamily: "monospace" }}>{status.scenario_id ?? "—"}</td>
            </tr>
            <tr>
              <td style={{ padding: "0.4rem 1rem 0.4rem 0", color: "#6b7280" }}>{t("demo.simTime")}</td>
              <td>{status.sim_time.toFixed(1)} min</td>
            </tr>
            <tr>
              <td style={{ padding: "0.4rem 1rem 0.4rem 0", color: "#6b7280" }}>{t("demo.realTime")}</td>
              <td>{status.real_time.toFixed(1)} s</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
