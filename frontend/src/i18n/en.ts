const en = {
  common: {
    loading: "Loading…",
    error: "Error",
    noData: "No data",
    status: {
      ok: "OK",
      degraded: "Degraded",
      critical: "Critical",
      offline: "Offline",
    },
    severity: {
      info: "Info",
      warning: "Warning",
      critical: "Critical",
    },
  },
  nav: {
    resident: "Community Status",
    dispatcher: "Dispatcher",
    analytics: "Analytics",
    events: "Events",
    demo: "Demo Panel",
  },
  resident: {
    title: "Community Energy Status",
    subtitle: "Real-time overview of community resource autonomy",
    totalObjects: "Objects",
    criticalAlerts: "Critical",
    degraded: "Degraded",
  },
  dispatcher: {
    title: "Dispatcher Dashboard",
    allObjects: "All Objects",
    autonomy: "Autonomy",
    alerts: "Alerts",
  },
  analytics: {
    title: "Object Analytics",
    resources: "Resources",
    timeseries: "Time Series",
    level: "Level",
    capacity: "Capacity",
  },
  events: {
    title: "Event Journal",
    code: "Code",
    object: "Object",
    severity: "Severity",
    raised: "Raised",
    resolved: "Resolved",
    decision: "Decision",
    noEvents: "No events recorded.",
  },
  demo: {
    title: "Demo Control Panel",
    scenario: "Scenario",
    start: "Start",
    stop: "Stop",
    reset: "Reset",
    step: "Step",
    simTime: "Sim time",
    realTime: "Wall time",
    running: "Running",
    stopped: "Stopped",
  },
} as const;

export default en;
export type I18nNamespace = typeof en;
