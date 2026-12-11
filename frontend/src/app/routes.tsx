/**
 * Route table. Navigation is generated from `NAV_ROUTES`, so adding a
 * screen means adding one entry here plus its `nav.*` i18n key.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from "react";

export interface AppRoute {
  /** Router path (may contain params). */
  path: string;
  /** Link target in the navigation bar. */
  navTo: string;
  /** i18n key under `nav.*`. */
  navKey: "resident" | "dispatcher" | "analytics" | "events" | "demo";
  Component: LazyExoticComponent<ComponentType>;
  /** Extra paths rendering the same screen. */
  aliases?: string[];
  end?: boolean;
  /** Hidden in public mode (see appMode.ts — UI only, not access control). */
  operatorOnly?: boolean;
}

export const NAV_ROUTES: AppRoute[] = [
  { path: "/", navTo: "/", navKey: "resident", end: true, Component: lazy(() => import("../pages/resident/ResidentPage")) },
  { path: "/dispatcher", navTo: "/dispatcher", navKey: "dispatcher", Component: lazy(() => import("../pages/dispatcher/DispatcherPage")) },
  {
    path: "/analytics",
    navTo: "/analytics",
    navKey: "analytics",
    aliases: ["/analytics/:objectId"],
    Component: lazy(() => import("../pages/analytics/AnalyticsPage")),
  },
  { path: "/events", navTo: "/events", navKey: "events", Component: lazy(() => import("../pages/events/EventsPage")) },
  { path: "/demo", navTo: "/demo", navKey: "demo", operatorOnly: true, Component: lazy(() => import("../pages/demo/DemoPage")) },
];

/** Routes available in the given UI mode. */
export function routesFor(mode: "public" | "operator"): AppRoute[] {
  return mode === "public" ? NAV_ROUTES.filter((r) => !r.operatorOnly) : NAV_ROUTES;
}
