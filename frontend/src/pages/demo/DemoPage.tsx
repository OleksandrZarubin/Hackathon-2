/**
 * Demo workspace (design/demo): scenario control, infrastructure scheme,
 * telemetry, forecast, optimizer, journal and ML for one object.
 * Operator only; hidden in public mode (the backend must authorize the
 * simulation endpoints — hiding is not a security boundary).
 *
 * All figures come from the API. Live sections need this object to be the
 * active run; otherwise they say so. Control logic: hooks/useSimulation.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { LiveAnomalyPanel } from "../../components/AnomalyPanel";
import DataFreshness from "../../components/DataFreshness";
import InfrastructureScene from "../../components/scene/InfrastructureScene";
import LivingField from "../../components/scene/LivingField";
import ObjectSelector from "../../components/ObjectSelector";
import { ErrorState, LoadingState } from "../../components/states";
import { formatSimTime } from "../../domain/format";
import { eventMinute, infrastructureNodes, sceneState, servedShare, type InfraId } from "../../domain/infrastructure";
import type { ChartGroup } from "../../domain/quantities";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useOptimizer } from "../../hooks/useOptimizer";
import { rememberObject, SELECTED_OBJECT_KEY } from "../../hooks/useSelectedObject";
import { useSimulation } from "../../hooks/useSimulation";
import { useLocalized } from "../../i18n/localized";
import type { EventJournalEntry, ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import "../../styles/demo.css";
import { AutonomyCard, JournalCard, MetricCards, PlanCard, ServicesCard, StrategyCard, TelemetryCard } from "./DemoPanels";
import EventToasts from "./EventToasts";
import MockDemoControls from "./MockDemoControls";
import ScenarioControl from "./ScenarioControl";

/** Backend max is 1000 samples; 480 = 8 h at 1-minute steps. */
const TIMESERIES_LIMIT = 480;

function remembered(): string {
  try {
    return globalThis.localStorage?.getItem(SELECTED_OBJECT_KEY) ?? "";
  } catch {
    return "";
  }
}

export default function DemoPage() {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const sim = useSimulation();
  const objects = useApiQuery(() => api.listObjects(), []);
  const [choice, setChoice] = useState("");

  const s = sim.status;
  const known = (id: string) => (objects.data?.some((o) => o.id === id) ? id : "");
  // A running simulation owns the workspace: it shows the object of the run.
  const objectId = (sim.running && s?.object_id) || choice || s?.object_id || known(remembered()) || objects.data?.[0]?.id || "";
  const live = !!s?.scenario_id && s.object_id === objectId;
  const runId = live ? (s.simulation_run_id ?? s.scenario_id ?? "run") : "";

  const detail = useApiQuery(() => api.getObject(objectId), [objectId, runId], { pollMs: POLL.live, enabled: !!objectId });
  const series = useApiQuery(() => api.getTimeseries(objectId, { limit: TIMESERIES_LIMIT }), [objectId, runId], { pollMs: POLL.live, enabled: live });
  const runtime = useApiQuery(() => api.getRuntimeState(), [objectId, runId], { pollMs: POLL.live, enabled: live });
  const events = useApiQuery(() => api.listEvents({ simulation_run_id: s?.simulation_run_id ?? undefined, limit: 500 }), [runId], { pollMs: POLL.events, enabled: live });

  return (
    <section className="page workspace">
      <LivingField variant="demoHead" />
      <LivingField variant="demoCorner" />
      <header className="workspace__head">
        <p className="workspace__kicker">{t("workspace.kicker")}</p>
        <h1>{t("workspace.title")}</h1>
        <p className="muted" role="timer">
          {t("workspace.virtualTime")} – <span className="num">{s ? formatSimTime(s.sim_time, t) : t("common.notAvailable")}</span>
        </p>
      </header>
      <div className="workspace__object">
        <ObjectSelector
          value={objectId}
          onChange={(id) => {
            setChoice(id);
            rememberObject(id);
          }}
          label={t("demo.object")}
          disabled={sim.running}
        />
      </div>
      <Workspace
        key={`${objectId}|${runId}`}
        runId={runId}
        live={live}
        detail={detail.data}
        channels={live ? (series.data ?? []) : []}
        runtime={runtime.data}
        events={live ? events.data : null}
        moving={sim.auto}
        onJournalChanged={events.refresh}
        problem={detail.error ? <ErrorState error={detail.error} onRetry={detail.refresh} inline={!!detail.data} /> : !detail.data && (detail.loading || objects.loading) ? <LoadingState /> : objects.error && !objects.data ? <ErrorState error={objects.error} onRetry={objects.refresh} /> : null}
        title={loc(detail.data?.name)}
        footer={<DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale || series.isStale} pollMs={detail.pollMs} />}
      />
      <div className="workspace__left">
        <ScenarioControl sim={sim} objectId={objectId} />
        <ServicesCard detail={detail.data} runtime={live ? runtime.data : null} />
        <MockDemoControls disabled={sim.busy !== null} onAction={(fn) => sim.act("demo", fn)} />
      </div>
    </section>
  );
}

interface WorkspaceProps {
  runId: string;
  live: boolean;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  events: EventJournalEntry[] | null;
  moving: boolean;
  onJournalChanged: () => Promise<void>;
  problem: React.ReactNode;
  title: string;
  footer: React.ReactNode;
}

/** Everything that belongs to one object and run; remounted (keyed) when either changes. */
function Workspace({ runId, live, detail, channels, runtime, events, moving, onJournalChanged, problem, title, footer }: WorkspaceProps) {
  const { t } = useTranslation();
  const [group, setGroup] = useState<ChartGroup>("supply");
  const [picked, setPicked] = useState<InfraId | null>(null);
  const opt = useOptimizer(runId, live, runtime);
  const state = sceneState(detail, live);
  const nodes = useMemo(() => (detail ? infrastructureNodes(detail, channels, runtime, live) : []), [detail, channels, runtime, live]);
  const markers = useMemo(() => {
    const minutes = (events ?? []).filter((e) => e.severity !== "info").map((e) => eventMinute(e.raised_at, channels));
    return [...new Set(minutes.filter((m) => m !== null))];
  }, [events, channels]);

  return (
    <>
      <MetricCards detail={detail} channels={channels} live={live} />
      <section className={`card workspace__scene workspace__scene--${state}`} aria-labelledby="scene-title">
        <div className="card__header">
          <div>
            <h2 id="scene-title" className="card__title">
              {t("workspace.scene.title")}
              {title && ` · ${title}`}
            </h2>
            <p className="muted small">{live ? (moving ? t("workspace.scene.hint") : t("workspace.scene.paused")) : t("workspace.scene.idle")}</p>
          </div>
          <span className={`scene-state scene-state--${state}`} role="status">
            {t(`workspace.scene.state.${state}`)}
          </span>
        </div>
        {problem}
        {detail && <InfrastructureScene nodes={nodes} state={state} served={servedShare(channels, live)} moving={moving} picked={picked} onPick={(n) => (setPicked(n.id), setGroup(n.chart))} />}
        {detail && footer}
      </section>
      <div className="workspace__bottom">
        <TelemetryCard channels={channels} group={group} onGroup={(g) => (setPicked(null), setGroup(g))} live={live} markers={markers} />
        <JournalCard events={events} live={live} runId={runId} onChanged={onJournalChanged} />
      </div>
      <div className="workspace__right">
        <AutonomyCard opt={opt} />
        <StrategyCard opt={opt} />
        <PlanCard opt={opt} />
        <LiveAnomalyPanel scope={runId} />
      </div>
      <EventToasts events={events} runId={runId} />
    </>
  );
}
