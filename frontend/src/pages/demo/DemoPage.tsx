/**
 * Demo workspace for one object, three areas: controls (left), digital twin with
 * key figures and telemetry (center), analytics (right). Side panels collapse
 * without unmounting anything; the journal has its own page.
 * Operator only; hidden in public mode (the backend must authorize the
 * simulation endpoints — hiding is not a security boundary).
 *
 * All figures come from the API. Live sections need this object to be the
 * active run; otherwise they say so. Control logic: hooks/useSimulation.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, getApiMode } from "../../api/client";
import { LiveAnomalyPanel } from "../../components/AnomalyPanel";
import DataFreshness from "../../components/DataFreshness";
import InfrastructureViewer3D from "../../components/scene/InfrastructureViewer3D";
import { EQUIPMENT_OF_INFRA, type EquipmentId } from "../../components/scene/equipment";
import type { ComponentId } from "../../components/scene/modelRegistry";
import LivingField from "../../components/scene/LivingField";
import ObjectSelector from "../../components/ObjectSelector";
import { ErrorState, LoadingState } from "../../components/states";
import { formatSimTime } from "../../domain/format";
import { eventMinute, infrastructureNodes, sceneState, type InfraId } from "../../domain/infrastructure";
import type { ChartGroup } from "../../domain/quantities";
import { POLL, useApiQuery } from "../../hooks/useApiQuery";
import { useOptimizer } from "../../hooks/useOptimizer";
import { rememberObject, SELECTED_OBJECT_KEY } from "../../hooks/useSelectedObject";
import { useSimulation } from "../../hooks/useSimulation";
import { useLocalized } from "../../i18n/localized";
import type { EventJournalEntry, ObjectDetail, RuntimeStateResponse, TimeSeriesChannel } from "../../types/api";
import "../../styles/demo.css";
import { AlertStrip, AutonomySection, MetricCards, PlanSection, ServicesCard, StrategySection, TelemetrySection } from "./DemoPanels";
import EquipmentList from "./EquipmentList";
import EventToasts from "./EventToasts";
import MockDemoControls from "./MockDemoControls";
import ScenarioControl from "./ScenarioControl";
import SidePanel from "./SidePanel";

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
  /** One selection for the equipment list and the 3D model. */
  const selectComponent = (component: ComponentId | null) => {
    setPicked({ scope, node: null, component });
    const chart = component && COMPONENT_CHART[component];
    if (chart) setGroup(chart);
  };
  /** Same rule as the viewer: a card picked last wins, otherwise the model part. */
  const activeEquipment: EquipmentId | null = selection.node ? EQUIPMENT_OF_INFRA[selection.node] : selection.component;
  const [panels, setPanels] = useState({ left: true, right: true });
  const presenting = !panels.left && !panels.right;
  const channels = live ? (series.data ?? []) : [];

  return (
    <section className={`page workspace ${panels.left ? "" : "workspace--no-left"} ${panels.right ? "" : "workspace--no-right"}`}>
      <LivingField variant="demoHead" />
      <LivingField variant="demoCorner" />
      <h1 className="visually-hidden">{t("workspace.title")}</h1>

      <SidePanel side="left" open={panels.left} onToggle={() => setPanels((p) => ({ ...p, left: !p.left }))}>
        <section className="demo-section">
          <ObjectSelector
            value={objectId}
            onChange={(id) => {
              setChoice(id);
              rememberObject(id);
            }}
            label={t("demo.object")}
            disabled={sim.running}
          />
        </section>
        <ScenarioControl sim={sim} objectId={objectId} />
        <EquipmentList objectId={objectId} detail={detail.data} channels={channels} runtime={runtime.data} live={live} active={activeEquipment} onSelect={selectComponent} />
        <MockDemoControls disabled={sim.busy !== null} onAction={(fn) => sim.act("demo", fn)} />
      </SidePanel>

      <SceneCard
        objectId={objectId}
        live={live}
        detail={detail.data}
        channels={channels}
        runtime={runtime.data}
        moving={sim.auto}
        problem={detail.error ? <ErrorState error={detail.error} onRetry={detail.refresh} inline={!!detail.data} /> : !detail.data && (detail.loading || objects.loading) ? <LoadingState /> : objects.error && !objects.data ? <ErrorState error={objects.error} onRetry={objects.refresh} /> : null}
        title={loc(detail.data?.name)}
        description={loc(detail.data?.description)}
        clock={s ? formatSimTime(s.sim_time, t) : t("common.notAvailable")}
        presenting={presenting}
        onPresent={() => setPanels({ left: presenting, right: presenting })}
        alerts={<AlertStrip events={live ? events.data : null} />}
        footer={<DataFreshness updatedAt={detail.updatedAt} isStale={detail.isStale || series.isStale} pollMs={detail.pollMs} />}
        selection={selection}
        onNode={(node, chart) => (setPicked({ scope, node, component: selection.component }), setGroup(chart))}
        onComponent={selectComponent}
      />
      <Workspace
        key={scope}
        group={group}
        onGroup={(g) => (setPicked({ scope, node: null, component: null }), setGroup(g))}
        runId={runId}
        live={live}
        detail={detail.data}
        channels={channels}
        runtime={runtime.data}
        events={live ? events.data : null}
        rightOpen={panels.right}
        onRight={() => setPanels((p) => ({ ...p, right: !p.right }))}
      />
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
  live: boolean;
  detail: ObjectDetail | null;
  channels: TimeSeriesChannel[];
  runtime: RuntimeStateResponse | null;
  moving: boolean;
  problem: React.ReactNode;
  title: string;
  description: string;
  clock: string;
  presenting: boolean;
  onPresent: () => void;
  alerts: React.ReactNode;
  footer: React.ReactNode;
  selection: { node: InfraId | null; component: ComponentId | null };
  onNode: (id: InfraId, chart: ChartGroup) => void;
  onComponent: (id: ComponentId | null) => void;
}

function SceneCard({ objectId, live, detail, channels, runtime, moving, problem, title, description, clock, presenting, onPresent, alerts, footer, selection, onNode, onComponent }: SceneCardProps) {
  const { t } = useTranslation();
  const state = sceneState(detail, live);
  const nodes = useMemo(() => (detail ? infrastructureNodes(detail, channels, runtime, live) : []), [detail, channels, runtime, live]);

  return (
    <section className={`workspace__scene workspace__scene--${state}`} aria-labelledby="scene-title">
      <div className="scene-head">
        <div className="scene-head__text">
          <h2 id="scene-title">
            {t("workspace.scene.title")}
            {title && ` · ${title}`}
          </h2>
          {description && (
            <p className="muted small clamp clamp--one" title={description}>
              {description}
            </p>
          )}
        </div>
        <p className="scene-head__clock muted small" role="timer">
          {t("workspace.virtualTime")} <span className="num">{clock}</span>
        </p>
        <span className={`scene-state scene-state--${state}`} role="status">
          {t(`workspace.scene.state.${state}`)}
          {live && !moving && ` · ${t("workspace.scene.paused")}`}
        </span>
        <button type="button" className="button--small" aria-pressed={presenting} onClick={onPresent}>
          {t("workspace.presentation")}
        </button>
      </div>
      {alerts}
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
        nodes={nodes}
        pickedNode={selection.node}
        onNode={onNode}
        moving={moving}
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
  rightOpen: boolean;
  onRight: () => void;
}

/** Everything that belongs to one object and run; remounted (keyed) when either changes. */
function Workspace({ group, onGroup, runId, live, detail, channels, runtime, events, rightOpen, onRight }: WorkspaceProps) {
  const opt = useOptimizer(runId, live, runtime);
  const markers = useMemo(() => {
    const minutes = (events ?? []).filter((e) => e.severity !== "info").map((e) => eventMinute(e.raised_at, channels));
    return [...new Set(minutes.filter((m) => m !== null))];
  }, [events, channels]);

  return (
    <>
      <div className="workspace__lower">
        <MetricCards detail={detail} channels={channels} live={live} />
        <TelemetrySection channels={channels} group={group} onGroup={onGroup} live={live} markers={markers} />
      </div>
      <SidePanel side="right" open={rightOpen} onToggle={onRight}>
        <AutonomySection opt={opt} live={live} />
        <PlanSection opt={opt} live={live} />
        <StrategySection opt={opt} live={live} />
        <LiveAnomalyPanel scope={runId} active={live || getApiMode() === "mock"} compact />
        <ServicesCard detail={detail} runtime={live ? runtime : null} />
      </SidePanel>
      <EventToasts events={events} runId={runId} />
    </>
  );
}
