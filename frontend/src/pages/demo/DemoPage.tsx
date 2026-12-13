/**
 * Demo workspace (design/demo): scenario control, 3D digital twin (2D scheme as fallback),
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
import InfrastructureViewer3D from "../../components/scene/InfrastructureViewer3D";
import type { ComponentId } from "../../components/scene/modelRegistry";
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

  // The scene card stays mounted across objects and runs: one WebGL context.
  const [group, setGroup] = useState<ChartGroup>("supply");
  const [picked, setPicked] = useState<{ scope: string; node: InfraId | null; component: ComponentId | null }>({ scope: "", node: null, component: null });
  const scope = `${objectId}|${runId}`;
  const selection = picked.scope === scope ? picked : { scope, node: null, component: null };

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
      <SceneCard
        objectId={objectId}
        runId={runId}
        live={live}
        detail={detail.data}
        channels={live ? (series.data ?? []) : []}
        runtime={runtime.data}
        moving={sim.auto}
        problem={detail.error ? <ErrorState error={detail.error} onRetry={detail.refresh} inline={!!detail.data} /> : !detail.data && (detail.loading || objects.loading) ? <LoadingState /> : objects.error && !objects.data ? <ErrorState error={objects.error} onRetry={objects.refresh} /> : null}
        title={loc(detail.data?.name)}
        footer={<DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale || series.isStale} pollMs={detail.pollMs} />}
        selection={selection}
        onNode={(node, chart) => (setPicked({ scope, node, component: null }), setGroup(chart))}
        onComponent={(component) => {
          setPicked({ scope, node: null, component });
          const chart = component && COMPONENT_CHART[component];
          if (chart) setGroup(chart);
        }}
      />
      <Workspace
        key={scope}
        group={group}
        onGroup={(g) => (setPicked({ scope, node: null, component: null }), setGroup(g))}
        runId={runId}
        live={live}
        detail={detail.data}
        channels={live ? (series.data ?? []) : []}
        runtime={runtime.data}
        events={live ? events.data : null}
        onJournalChanged={events.refresh}
      />
      <div className="workspace__left">
        <ScenarioControl sim={sim} objectId={objectId} />
        <ServicesCard detail={detail.data} runtime={live ? runtime.data : null} />
        <MockDemoControls disabled={sim.busy !== null} onAction={(fn) => sim.act("demo", fn)} />
      </div>
    </section>
  );
}

/** Telemetry tab with the history of a 3D component. */
const COMPONENT_CHART: Partial<Record<ComponentId, ChartGroup>> = {
  solar_panels: "supply",
  generator: "fuel",
  battery_room: "battery",
  water_tank: "water",
  pump_unit: "water",
};

interface SceneCardProps {
  objectId: string;
  runId: string;
  live: boolean;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  moving: boolean;
  problem: React.ReactNode;
  title: string;
  footer: React.ReactNode;
  selection: { node: InfraId | null; component: ComponentId | null };
  onNode: (id: InfraId, chart: ChartGroup) => void;
  onComponent: (id: ComponentId | null) => void;
}

function SceneCard({ objectId, runId, live, detail, channels, runtime, moving, problem, title, footer, selection, onNode, onComponent }: SceneCardProps) {
  const { t } = useTranslation();
  const state = sceneState(detail, live);
  const nodes = useMemo(() => (detail ? infrastructureNodes(detail, channels, runtime, live) : []), [detail, channels, runtime, live]);
  const scheme = detail && (
    <InfrastructureScene key={`${objectId}|${runId}`} nodes={nodes} state={state} served={servedShare(channels, live)} moving={moving} picked={selection.node} onPick={(n) => onNode(n.id, n.chart)} />
  );

  return (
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
      <InfrastructureViewer3D
        objectId={objectId}
        category={detail?.category}
        detail={detail}
        channels={channels}
        runtime={runtime}
        live={live}
        selected={selection.component}
        onSelect={onComponent}
        fallback={scheme}
      />
      {detail && footer}
    </section>
  );
}

interface WorkspaceProps {
  group: ChartGroup;
  onGroup: (group: ChartGroup) => void;
  runId: string;
  live: boolean;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  events: EventJournalEntry[] | null;
  onJournalChanged: () => Promise<void>;
}

/** Everything that belongs to one object and run; remounted (keyed) when either changes. */
function Workspace({ group, onGroup, runId, live, detail, channels, runtime, events, onJournalChanged }: WorkspaceProps) {
  const opt = useOptimizer(runId, live, runtime);
  const markers = useMemo(() => {
    const minutes = (events ?? []).filter((e) => e.severity !== "info").map((e) => eventMinute(e.raised_at, channels));
    return [...new Set(minutes.filter((m) => m !== null))];
  }, [events, channels]);

  return (
    <>
      <MetricCards detail={detail} channels={channels} live={live} />
      <div className="workspace__bottom">
        <TelemetryCard channels={channels} group={group} onGroup={onGroup} live={live} markers={markers} />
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
