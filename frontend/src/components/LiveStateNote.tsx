import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { formatSimTime } from "../domain/format";
import { POLL, useApiQuery } from "../hooks/useApiQuery";

/**
 * Says whether an object's data is live simulation state or the static
 * configuration snapshot. The backend simulates one object at a time; all
 * other objects return their config values.
 */
export default function LiveStateNote({ objectId }: { objectId: string }) {
  const { t } = useTranslation();
  const sim = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.live });
  const s = sim.data;
  if (!s) return null;
  const live = s.object_id === objectId && s.scenario_id !== null;
  return (
    <p className={`live-note ${live ? "live-note--live" : ""}`} role="note">
      {live
        ? t(s.running && s.auto_running ? "liveState.running" : "liveState.paused", { time: formatSimTime(s.sim_time, t) })
        : t("liveState.snapshot")}
    </p>
  );
}
