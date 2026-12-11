/**
 * English translation resources — the reference namespace.
 *
 * `I18nNamespace` is derived from this object with every leaf widened to
 * `string`, so `uk.ts` must provide exactly the same key tree (ADR-006).
 */
const en = {
  app: {
    name: "SEAC",
    fullName: "Smart Energy & Autonomy Coordinator",
    skipToContent: "Skip to content",
    simulationNotice: "Simulation only — no physical systems are controlled.",
  },
  common: {
    loading: "Loading…",
    error: "Error",
    retry: "Retry",
    noData: "No data",
    notAvailable: "—",
    lastUpdated: "Updated {{time}}",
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
    trend: {
      rising: "Rising",
      stable: "Stable",
      falling: "Falling",
    },
  },
  errors: {
    network: "Cannot reach the server.",
    timeout: "The server did not respond in time.",
    notFound: "The requested resource was not found.",
    http: "Server error ({{status}}).",
    unknown: "Unexpected error.",
  },
  apiMode: {
    label: "Data source",
    mock: "Mock API",
    http: "Live API",
  },
  language: {
    label: "Language",
    en: "English",
    uk: "Українська",
  },
  nav: {
    label: "Main navigation",
    resident: "Community Status",
    dispatcher: "Dispatcher",
    analytics: "Analytics",
    events: "Events",
    demo: "Demo Panel",
  },
  notFound: {
    title: "Page not found",
    back: "Back to community status",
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
    object: "Object",
    category: "Category",
    status: "Status",
    autonomy: "Autonomy",
    alerts: "Alerts",
    open: "Open analytics",
  },
  analytics: {
    title: "Object Analytics",
    selectObject: "Select object",
    selectPrompt: "Select an object to see its resources.",
    resources: "Resources",
    resource: "Resource",
    timeseries: "Time Series",
    timeseriesEmpty: "Time series will appear once the simulator runs.",
    level: "Level",
    capacity: "Capacity",
    trend: "Trend",
    status: "Status",
  },
  events: {
    title: "Event Journal",
    code: "Code",
    object: "Object",
    severity: "Severity",
    message: "Message",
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
    state: "State",
    simTime: "Sim time",
    realTime: "Wall time",
    running: "Running",
    stopped: "Stopped",
    minutes: "{{value}} min",
    seconds: "{{value}} s",
  },
} as const;

type DeepString<T> = { readonly [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };

export type I18nNamespace = DeepString<typeof en>;

const typed: I18nNamespace = en;
export default typed;
