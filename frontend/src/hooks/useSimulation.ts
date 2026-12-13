/**
 * Simulation control for the Demo workspace. A run targets ONE object:
 * start loads it, resume/pause switch the server-side auto-advance loop,
 * stop ends it. Status is polled (read-only); only explicit operator actions
 * POST. Manual steps are N sequential POST /step, cancellable.
 */
import { useRef, useState } from "react";
import { api } from "../api/client";
import { POLL, useApiQuery } from "./useApiQuery";
import { rememberObject } from "./useSelectedObject";

export type SimAction = "start" | "resume" | "pause" | "stop" | "step" | "reset" | "speed" | "demo";

/** speed_factor = virtual-time acceleration: ×60 = one virtual minute per real second. */
const DEFAULT_SPEED = 60;

export function useSimulation() {
  const query = useApiQuery(() => api.simulationStatus(), [], { pollMs: POLL.simulation });
  const [chosenSpeed, setChosenSpeed] = useState(DEFAULT_SPEED);
  const [busy, setBusy] = useState<SimAction | null>(null);
  const [failure, setFailure] = useState<{ action: SimAction; error: unknown } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const cancelled = useRef(false);

  const s = query.data;
  const running = !!s?.running;
  const auto = running && !!s?.auto_running;

  const act = async (action: SimAction, fn: () => Promise<unknown>) => {
    setBusy(action);
    setFailure(null);
    try {
      await fn();
    } catch (error) {
      setFailure({ action, error });
    } finally {
      setBusy(null);
      setProgress(null);
      await query.refresh();
    }
  };

  return {
    query,
    status: s,
    running,
    auto,
    busy,
    failure,
    progress,
    speed: running && s ? s.speed_factor : chosenSpeed,
    act,
    start: (objectId: string, scenarioId: string) =>
      act("start", async () => {
        await api.startSimulation({ object_id: objectId, scenario_id: scenarioId, speed_factor: chosenSpeed });
        rememberObject(objectId);
        await api.resumeSimulation();
      }),
    resume: () => act("resume", () => api.resumeSimulation()),
    pause: () => act("pause", () => api.pauseSimulation()),
    stop: () => act("stop", () => api.stopSimulation()),
    reset: () => act("reset", () => api.resetSimulation()),
    setSpeed: (f: number) => {
      setChosenSpeed(f);
      if (running) void act("speed", () => api.setSimulationSpeed(f));
    },
    /** Stops early when the run ends or on cancel. */
    step: (n: number) =>
      act("step", async () => {
        cancelled.current = false;
        for (let i = 0; i < n && !cancelled.current; i++) {
          setProgress({ done: i, total: n });
          const r = await api.stepSimulation();
          if (!r.running) break;
        }
      }),
    cancelSteps: () => {
      cancelled.current = true;
    },
  };
}
export type Simulation = ReturnType<typeof useSimulation>;
