/**
 * Demo engine for the Mock API — a SCRIPTED DEMO, NOT A PHYSICAL MODEL.
 *
 * Purpose: let the UI be developed and demoed without the backend. Levels
 * move by fixed per-minute drift values from objects.json; scenario events
 * just flip flags (grid outage, voltage sag). Physical calculations belong
 * to the backend Digital Twin (ARCHITECTURE.md).
 *
 * Time model (mirrors backend B4): `start` loads a run without advancing;
 * `resume` starts the auto-advance loop, `pause` stops it, `step` advances
 * one minute while a run is loaded. While auto-running, simulated time
 * follows the wall clock at `speed_factor` simulated MINUTES per real
 * second (contract semantics). State is brought up to date lazily on every
 * read, so the result does NOT depend on how often the UI polls — reads
 * never drive the simulation.
 *
 * Mirrors the contract otherwise too: a run targets ONE object (the others
 * keep their snapshot), telemetry uses backend channel keys, and
 * autonomy_hours is null (the mock never fabricates a forecast).
 */
import type {
  AlertItem,
  ConsumerState,
  EquipmentState,
  EventJournalEntry,
  HealthStatus,
  LocalizedText,
  ObjectDetail,
  ObjectSummary,
  DynamicPlanAction,
  ResourceState,
  RuntimeStateResponse,
  SavedPlan,
  SimulationStatus,
  TimeSeriesChannel,
  Trend,
} from "../types/api";
import { mockEvents, mockObjects, mockScenarios, type MockChannelSpec, type MockObjectFixture } from "./index";

export const DEFAULT_SPEED_FACTOR = 60; // virtual-time acceleration: ×60 = 1 virtual minute per real second
const HISTORY_MINUTES = 120;
const MAX_POINTS = 720;
const MAX_STEPS_PER_READ = 2880;
const SAG_VOLTAGE = 198;
const MOCK_SOURCE = "mock-demo";

export class UnknownEntityError extends Error {}
/** Needs an active run (backend answers 409). */
export class NoActiveSimulationError extends Error {}

interface ObjState {
  base: MockObjectFixture;
  resources: ResourceState[];
  equipment: EquipmentState[];
  consumers: ConsumerState[];
  alerts: AlertItem[];
  channels: TimeSeriesChannel[];
  status: HealthStatus;
  scenarioOutage: boolean;
  manualOutage: boolean;
  sag: boolean;
  commsLost: boolean;
  waterLoss: boolean;
}

export type DemoIncident = "grid_outage" | "connectivity_loss" | "water_supply_loss";

const wobble = (minute: number, phase: number) => Math.sin(minute / 7 + phase);
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export class DemoEngine {
  private readonly now: () => number;
  private objects = new Map<string, ObjState>();
  private events: EventJournalEntry[];
  private sim!: SimulationStatus;
  private runningSince: number | null = null;
  private carryMinutes = 0;
  /** Simulated epoch (unix seconds) at sim_time = 0. */
  private readonly epochS: number;
  private seq = 0;
  private runSeq = 0;
  /** Unix seconds of the current run's virtual minute 0. */
  private runEpochS = 0;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
    this.epochS = Math.floor(now() / 60_000) * 60;
    this.events = structuredClone(mockEvents);
    this.resetState();
  }

  // ---- reads ----------------------------------------------------------

  status(): SimulationStatus {
    this.advance();
    return structuredClone(this.sim);
  }

  listObjects(): ObjectSummary[] {
    this.advance();
    return [...this.objects.values()].map((o) => ({
      id: o.base.id,
      name: o.base.name,
      category: o.base.category,
      status: o.status,
      autonomy_hours: null, // the mock never fabricates a forecast
      alerts: o.alerts.length, // contract: exactly len(detail.alerts)
    }));
  }

  getObject(id: string): ObjectDetail {
    this.advance();
    const o = this.obj(id);
    return structuredClone({
      id: o.base.id,
      name: o.base.name,
      description: o.base.description,
      category: o.base.category,
      status: o.status,
      autonomy_hours: null,
      resources: o.resources,
      timeseries: o.channels,
      alerts: o.alerts,
      consumers: o.consumers,
      equipment: o.equipment,
      maintenance: o.base.maintenance ?? [],
      anomaly_score: null, // no ML in the mock — never fabricate a score
    });
  }

  listEvents(): EventJournalEntry[] {
    this.advance();
    return structuredClone(this.events);
  }

  // ---- simulation control ----------------------------------------------

  start(scenarioId: string, objectId: string, speedFactor?: number): void {
    if (!mockScenarios.some((s) => s.id === scenarioId)) throw new UnknownEntityError(scenarioId);
    this.obj(objectId);
    if (speedFactor !== undefined && !(speedFactor > 0)) throw new RangeError("speed_factor must be > 0");
    this.advance();
    if (this.sim.scenario_id !== scenarioId || objectId !== this.sim.object_id) {
      this.resetState();
      this.sim = { ...this.sim, scenario_id: scenarioId, object_id: objectId };
    }
    this.sim = { ...this.sim, simulation_run_id: `mock-run-${++this.runSeq}`, running: true, auto_running: false, speed_factor: speedFactor ?? this.sim.speed_factor };
    this.runningSince = null;
    this.journal(null, "simulation.started", "info", { en: "Simulation started", uk: "Симуляцію запущено" }, { scenario_id: scenarioId });
  }

  stop(): void {
    this.advance();
    if (this.sim.running) this.journal(null, "simulation.stopped", "info", { en: "Simulation stopped", uk: "Симуляцію зупинено" }, {});
    this.sim = { ...this.sim, running: false, auto_running: false };
    this.runningSince = null;
  }

  /** Stop the auto-advance loop; the run stays loaded. */
  pause(): void {
    this.advance();
    this.sim = { ...this.sim, auto_running: false };
    this.runningSince = null;
  }

  /** Start/continue the auto-advance loop of the loaded run. */
  resume(): void {
    this.advance();
    if (!this.sim.scenario_id) throw new NoActiveSimulationError();
    this.sim = { ...this.sim, running: true, auto_running: true };
    this.runningSince = this.now();
  }

  /** Per-consumer served state + per-equipment availability of the active run. */
  runtimeState(): RuntimeStateResponse {
    this.advance();
    if (!this.sim.scenario_id || !this.sim.object_id) throw new NoActiveSimulationError();
    const o = this.obj(this.sim.object_id);
    return structuredClone({
      object_id: o.base.id,
      scenario_id: this.sim.scenario_id,
      sim_time_minutes: this.sim.sim_time,
      consumers: o.consumers.map((c) => ({
        consumer_id: c.id,
        name: c.name,
        priority: c.priority,
        sheddable: c.sheddable,
        served: c.powered !== false,
        unserved_reason: c.powered === false ? "insufficient_supply" : null,
      })),
      services: Object.fromEntries(o.equipment.map((e) => [e.id, e.status !== "offline"])),
    });
  }

  /** Like B2: one step, only while running. */
  step(): { sim_time: number; running: boolean } {
    this.advance();
    if (this.sim.running) this.stepOnce();
    return { sim_time: this.sim.sim_time, running: this.sim.running };
  }

  reset(): void {
    this.resetState();
    this.journal(null, "simulation.reset", "info", { en: "Simulation reset", uk: "Симуляцію скинуто" }, {});
  }

  setSpeed(factor: number): void {
    if (!(factor > 0)) throw new RangeError("speed_factor must be > 0");
    this.advance();
    this.sim = { ...this.sim, speed_factor: factor };
  }

  /** Safety rule 4: saving a plan only journals it. */
  savePlan(actions: DynamicPlanAction[]): SavedPlan {
    this.advance();
    const plan: SavedPlan = {
      plan_id: `mock-plan-${++this.seq}`,
      scenario_id: this.sim.scenario_id ?? "none",
      created_at: new Date(this.now()).toISOString(),
      actions: structuredClone(actions),
    };
    this.journal(null, "plan.saved", "info", { en: "Operator saved a resource-saving plan", uk: "Оператор зберіг план економії ресурсів" }, { plan_id: plan.plan_id, actions: actions.length }, plan.plan_id);
    return plan;
  }

  // ---- demo controls (mock only) ---------------------------------------

  setIncident(objectId: string, incident: DemoIncident, active: boolean): void {
    this.advance();
    const o = this.obj(objectId);
    if (incident === "grid_outage") o.manualOutage = active;
    if (incident === "connectivity_loss") o.commsLost = active;
    if (incident === "water_supply_loss") o.waterLoss = active;
    this.recompute(o);
  }

  setResourceLevel(objectId: string, resourceId: string, level: number): void {
    this.advance();
    const o = this.obj(objectId);
    const r = o.resources.find((x) => x.resource_id === resourceId);
    if (!r) throw new UnknownEntityError(resourceId);
    r.level = this.clamp(r, level);
    this.recompute(o);
    this.sample(o);
  }

  injectNotice(objectId: string | null): void {
    if (objectId) this.obj(objectId);
    this.journal(objectId, "demo.notice", "info", { en: "Demo notice injected by operator", uk: "Демонстраційне повідомлення від оператора" }, {});
  }

  incidents(objectId: string): Record<DemoIncident, boolean> {
    const o = this.obj(objectId);
    return { grid_outage: o.manualOutage, connectivity_loss: o.commsLost, water_supply_loss: o.waterLoss };
  }

  // ---- internals --------------------------------------------------------

  private obj(id: string): ObjState {
    const o = this.objects.get(id);
    if (!o) throw new UnknownEntityError(id);
    return o;
  }

  private resetState() {
    this.sim = { scenario_id: null, object_id: null, simulation_run_id: null, running: false, auto_running: false, sim_time: 0, real_time: 0, speed_factor: this.sim?.speed_factor ?? DEFAULT_SPEED_FACTOR };
    this.runningSince = null;
    this.carryMinutes = 0;
    this.runEpochS = this.epochS;
    // Resolve anything left open by a previous run (history itself is kept).
    const ts = new Date(this.now()).toISOString();
    for (const e of this.events) if (e.status !== "resolved") Object.assign(e, { status: "resolved", resolved_at: ts });
    this.objects = new Map(
      mockObjects.map((f) => {
        const o: ObjState = {
          base: f,
          resources: structuredClone(f.resources),
          equipment: structuredClone(f.equipment ?? []),
          consumers: structuredClone(f.consumers ?? []),
          alerts: [],
          channels: f.mock.channels.map((c) => ({ resource_id: c.key, quantity: c.key, unit: c.unit, data: [] })),
          status: "ok",
          scenarioOutage: false,
          manualOutage: false,
          sag: false,
          commsLost: false,
          waterLoss: false,
        };
        this.recompute(o, false);
        this.seedHistory(o);
        return [f.id, o];
      }),
    );
  }

  /** Back-fills history so charts are not empty before the first run. */
  private seedHistory(o: ObjState) {
    for (let back = HISTORY_MINUTES; back >= 1; back--) {
      const minute = -back;
      o.channels.forEach((ch, i) => {
        const spec = o.base.mock.channels[i];
        const r = o.resources.find((x) => x.resource_id === spec.resource_id);
        const drift = o.base.mock.drift.normal[spec.resource_id] ?? 0;
        const level = r ? this.clamp(r, r.level - drift * back) : 0;
        ch.data.push(this.point(minute, this.channelValue(o, spec, level, minute)));
      });
    }
    this.sample(o);
  }

  private advance() {
    if (!this.sim.running || !this.sim.auto_running || this.runningSince === null) return;
    const t = this.now();
    const elapsedS = (t - this.runningSince) / 1000;
    this.runningSince = t;
    this.sim = { ...this.sim, real_time: this.sim.real_time + elapsedS };
    const minutes = (elapsedS * this.sim.speed_factor) / 60 + this.carryMinutes;
    const steps = Math.floor(minutes);
    this.carryMinutes = minutes - steps;
    for (let i = 0; i < Math.min(steps, MAX_STEPS_PER_READ) && this.sim.running; i++) this.stepOnce();
  }

  private stepOnce() {
    const scenario = mockScenarios.find((s) => s.id === this.sim.scenario_id);
    this.sim = { ...this.sim, sim_time: this.sim.sim_time + 1 };
    const m = this.sim.sim_time;
    for (const o of this.objects.values()) {
      if (this.sim.object_id !== o.base.id) continue; // other objects keep their snapshot (as in B2)
      const active = (type: string) => !!scenario?.mock_events.some((e) => e.type === type && m >= e.at_minute && m < e.at_minute + e.duration_minutes);
      o.scenarioOutage = active("grid.outage");
      o.sag = active("grid.voltage_sag");
      const outage = o.scenarioOutage || o.manualOutage;
      const drift = outage ? o.base.mock.drift.outage : o.base.mock.drift.normal;
      for (const r of o.resources) {
        let d = drift[r.resource_id] ?? 0;
        if (o.waterLoss && r.kind === "water") d = Math.min(d, -(r.capacity ?? r.level) * 0.005);
        r.level = round(this.clamp(r, r.level + d));
      }
      this.recompute(o);
      this.sample(o);
    }
    if (scenario && m >= scenario.duration_minutes) {
      this.sim = { ...this.sim, running: false, auto_running: false };
      this.runningSince = null;
      this.journal(null, "simulation.finished", "info", { en: "Scenario finished", uk: "Сценарій завершено" }, { scenario_id: scenario.id });
    }
  }

  private clamp(r: ResourceState, v: number) {
    return Math.max(0, r.capacity !== null ? Math.min(v, r.capacity) : v);
  }

  private channelValue(o: ObjState, spec: MockChannelSpec, level: number, minute: number): number {
    const r = o.resources.find((x) => x.resource_id === spec.resource_id);
    if (spec.zero_when_offline && r?.status === "offline") return 0;
    if (spec.key === "voltage_v" && o.sag) return SAG_VOLTAGE;
    if (spec.source === "level") return round(level * (spec.scale ?? 1));
    if (spec.source === "percent") return r?.capacity ? round((level / r.capacity) * 100, 1) : 0;
    return round((spec.base ?? 0) + (spec.amplitude ?? 0) * wobble(minute, spec.key.length));
  }

  private sample(o: ObjState) {
    const minute = this.sim.sim_time;
    o.channels.forEach((ch, i) => {
      const spec = o.base.mock.channels[i];
      const r = o.resources.find((x) => x.resource_id === spec.resource_id);
      const point = this.point(minute, this.channelValue(o, spec, r?.level ?? 0, minute));
      const last = ch.data[ch.data.length - 1];
      if (last && last.simulation_minute === minute) ch.data[ch.data.length - 1] = point;
      else ch.data.push(point);
      if (ch.data.length > MAX_POINTS) ch.data.splice(0, ch.data.length - MAX_POINTS);
    });
  }

  /** Derives statuses, equipment, consumers, autonomy and alerts from flags + levels. */
  private recompute(o: ObjState, emit = true) {
    const outage = o.scenarioOutage || o.manualOutage;
    const drift = outage ? o.base.mock.drift.outage : o.base.mock.drift.normal;
    const gridId = o.base.mock.grid_resource;

    for (const r of o.resources) {
      const base = o.base.resources.find((x) => x.resource_id === r.resource_id)!;
      const isGrid = r.resource_id === gridId;
      const isComms = r.kind === "connectivity";
      if ((isGrid && outage) || (isComms && o.commsLost)) {
        r.level = 0;
        r.status = "offline";
      } else {
        if ((isGrid || isComms) && r.status === "offline") r.level = base.level;
        const reserve = r.reserve_level ?? null;
        r.status = reserve === null ? "ok" : r.level <= reserve ? "critical" : r.level <= reserve * 1.5 ? "degraded" : "ok";
      }
      const d = (o.waterLoss && r.kind === "water" ? -1 : 0) || (drift[r.resource_id] ?? 0);
      r.trend = (d > 0 ? "rising" : d < 0 ? "falling" : "stable") as Trend;
    }

    for (const e of o.equipment) {
      const gridDown = outage && o.base.mock.grid_dependent_equipment.includes(e.id);
      const commsDown = o.commsLost && e.type === "network_link";
      e.status = gridDown || commsDown ? "offline" : "ok";
    }
    for (const c of o.consumers) {
      const eq = c.equipment ? o.equipment.find((e) => e.id === c.equipment) : undefined;
      c.powered = eq ? eq.status !== "offline" : true;
    }

    const rank: Record<HealthStatus, number> = { ok: 0, degraded: 1, offline: 1, critical: 2 };
    const worst = o.resources.reduce((w, r) => Math.max(w, rank[r.status]), 0);
    o.status = (["ok", "degraded", "critical"] as const)[worst];

    if (emit) this.syncAlerts(o, outage);
  }

  private syncAlerts(o: ObjState, outage: boolean) {
    const wanted = new Map<string, { code: string; severity: AlertItem["severity"]; message: LocalizedText; params: EventJournalEntry["params"] }>();
    if (outage) wanted.set("grid.outage", { code: "grid.outage", severity: "critical", message: { en: "Grid power lost", uk: "Відключення від мережі" }, params: {} });
    if (o.sag) wanted.set("grid.voltage_sag", { code: "grid.voltage_sag", severity: "warning", message: { en: `Voltage sag detected: ${SAG_VOLTAGE} V`, uk: `Просадка напруги: ${SAG_VOLTAGE} В` }, params: { voltage_v: SAG_VOLTAGE } });
    if (o.commsLost) wanted.set("connectivity.loss", { code: "connectivity.loss", severity: "warning", message: { en: "Connectivity lost", uk: "Втрачено зв'язок" }, params: {} });
    if (o.waterLoss) wanted.set("water.supply_loss", { code: "water.supply_loss", severity: "warning", message: { en: "Water supply lost", uk: "Втрачено водопостачання" }, params: {} });
    for (const r of o.resources) {
      if (r.status === "critical") {
        wanted.set(`resource.below_reserve:${r.resource_id}`, { code: "resource.below_reserve", severity: "critical", message: { en: `${r.name.en} below reserve level`, uk: `${r.name.uk}: нижче резервного рівня` }, params: { resource_id: r.resource_id, level: r.level } });
      } else if (r.status === "degraded") {
        wanted.set(`resource.low:${r.resource_id}`, { code: "resource.low", severity: "warning", message: { en: `${r.name.en} approaching reserve level`, uk: `${r.name.uk}: наближається до резерву` }, params: { resource_id: r.resource_id, level: r.level } });
      }
    }

    const nowIso = new Date(this.now()).toISOString();
    // Clear alerts that no longer apply and resolve their journal entries.
    o.alerts = o.alerts.filter((a) => {
      if (wanted.has(a.id.split("@")[1])) return true;
      const ev = this.events.find((e) => e.id === a.id);
      if (ev) Object.assign(ev, { status: "resolved", resolved_at: nowIso });
      return false;
    });
    for (const [key, w] of wanted) {
      if (o.alerts.some((a) => a.id.split("@")[1] === key)) continue;
      const id = `mock-${++this.seq}@${key}`;
      o.alerts.push({ id, object_id: o.base.id, type: w.code.split(".")[0], reason_code: w.code, severity: w.severity, status: "active", timestamp: nowIso, message: w.message, params: w.params, acknowledged_at: null, resolved_at: null });
      this.events.unshift({ id, object_id: o.base.id, simulation_run_id: this.sim.simulation_run_id ?? null, code: w.code, severity: w.severity, status: "active", message: w.message, params: { ...w.params, source: MOCK_SOURCE, sim_minute: this.sim.sim_time }, raised_at: nowIso, acknowledged_at: null, resolved_at: null, decision: null });
    }
  }

  private journal(objectId: string | null, code: string, severity: EventJournalEntry["severity"], message: LocalizedText, params: EventJournalEntry["params"], decision: string | null = null) {
    const nowIso = new Date(this.now()).toISOString();
    // One-off records are journalled as already resolved (as the backend does).
    this.events.unshift({
      id: `mock-${++this.seq}`,
      object_id: objectId,
      simulation_run_id: this.sim?.simulation_run_id ?? null,
      code,
      severity,
      status: "resolved",
      message,
      params: { ...params, source: MOCK_SOURCE },
      raised_at: nowIso,
      acknowledged_at: null,
      resolved_at: nowIso,
      decision,
    });
  }

  /** Operator acknowledgement: active → acknowledged; never resolves. */
  acknowledge(eventId: string): EventJournalEntry {
    this.advance();
    const ev = this.events.find((e) => e.id === eventId);
    if (!ev || ev.status === "resolved") throw new UnknownEntityError(eventId);
    if (ev.status === "active") {
      const at = new Date(this.now()).toISOString();
      Object.assign(ev, { status: "acknowledged", acknowledged_at: at });
      for (const o of this.objects.values()) for (const a of o.alerts) if (a.id === eventId) Object.assign(a, { status: "acknowledged", acknowledged_at: at });
    }
    return structuredClone(ev);
  }

  private point(minute: number, value: number) {
    return { ts: this.runEpochS + minute * 60, simulation_minute: minute, value, created_at: new Date(this.now()).toISOString() };
  }
}
