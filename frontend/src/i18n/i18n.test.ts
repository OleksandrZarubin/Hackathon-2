import { describe, expect, it } from "vitest";
import en from "./en";
import uk from "./uk";
import i18n, { LANGUAGE_STORAGE_KEY, setLanguage, toLanguage } from "./index";
import { pickLocalized } from "./localized";
import { EVENT_STATUSES, EVENT_TYPES } from "../domain/events";
import { FORECAST_SUBSYSTEMS } from "../domain/optimizer";
import { CHART_GROUPS, TELEMETRY_KEYS } from "../domain/quantities";
import { RESIDENT_SERVICES } from "../domain/resources";
import { PRIORITIES, SEVERITIES } from "../domain/status";

type Tree = { readonly [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("translations", () => {
  const enLeaves = leaves(en);
  const ukLeaves = leaves(uk);

  it("en and uk have identical key sets", () => {
    expect([...ukLeaves.keys()].sort()).toEqual([...enLeaves.keys()].sort());
  });

  it("no translation is empty", () => {
    for (const [k, v] of [...enLeaves, ...ukLeaves]) expect(v.trim(), k).not.toBe("");
  });

  it("interpolation placeholders match between languages", () => {
    for (const [k, v] of enLeaves) expect(placeholders(ukLeaves.get(k) ?? ""), k).toEqual(placeholders(v));
  });
});

describe("dynamic keys (t(`group.${value}`)) cover every enum value in both languages", () => {
  const enLeaves = leaves(en);
  const ukLeaves = leaves(uk);
  const groups: Record<string, readonly string[]> = {
    "common.severity": SEVERITIES,
    "common.status": ["ok", "degraded", "critical", "offline", "unknown", "not_applicable"],
    "common.trend": ["rising", "stable", "falling"],
    priority: PRIORITIES,
    "charts.group": CHART_GROUPS,
    telemetry: Object.keys(TELEMETRY_KEYS),
    eventStatus: EVENT_STATUSES,
    eventType: EVENT_TYPES,
    "forecast.subsystem": FORECAST_SUBSYSTEMS,
    "optimizer.status": ["feasible", "partial_solution", "infeasible", "no_action_needed"],
    "optimizer.action": ["shed", "restore"],
    "optimizer.method": ["brute_force", "beam_search"],
    "optimizer.strategyName": ["A", "B", "C"],
    "reasonCode.optimizer": ["shed_to_extend_critical_autonomy", "no_shed_needed"],
    safetyConstraint: ["never-critical", "respects-reserve-level"],
    service: RESIDENT_SERVICES,
    resourceKind: ["electricity", "water", "heat", "fuel", "connectivity", "generic"],
    equipmentType: ["solar_array", "battery", "grid_connection", "generator", "pump", "storage_tank", "heat_source", "elevator", "lighting", "network_link", "load", "custom"],
    "demo.action": ["start", "resume", "pause", "stop", "step", "reset", "speed", "demo"],
    // Every code the backend's event_messages.py can emit (API 0.4.0).
    eventCode: [
      "grid.outage", "grid.voltage_sag", "water.supply_loss", "water.low_reserve", "water.pump_offline",
      "generator.failure", "generator.stalled", "fault.unimplemented_type", "battery.low_reserve", "battery.depleted",
      "infrastructure.elevator_offline", "fuel.critically_low", "power.critical_consumer_unserved", "plan.confirmed",
      "anomaly.voltage_sag", "anomaly.voltage_surge", "anomaly.load_abnormal", "anomaly.battery_soc_low", "anomaly.battery_overheat", "anomaly.water_level_low", "anomaly.fuel_level_low", "anomaly.indoor_temp_out_of_range", "anomaly.sensor_out_of_range", "anomaly.resource_critical_reserve", "anomaly.ml_detected",
    ],
  };
  for (const [group, values] of Object.entries(groups)) {
    it(group, () => {
      for (const v of values) {
        expect(enLeaves.has(`${group}.${v}`), `en ${group}.${v}`).toBe(true);
        expect(ukLeaves.has(`${group}.${v}`), `uk ${group}.${v}`).toBe(true);
      }
    });
  }
});

describe("language handling", () => {
  it("defaults to Ukrainian", () => {
    expect(i18n.language).toBe("uk");
    expect(i18n.t("nav.events")).toBe("Журнал подій");
  });

  it("setLanguage switches, persists and updates <html lang>", async () => {
    await setLanguage("en");
    expect(i18n.t("nav.events")).toBe("Events");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("normalises regional and unknown codes", () => {
    expect(toLanguage("en-US")).toBe("en");
    expect(toLanguage("uk-UA")).toBe("uk");
    expect(toLanguage("de")).toBe("uk");
    expect(toLanguage(undefined)).toBe("uk");
  });

  it("pickLocalized selects the active variant with fallback", () => {
    expect(pickLocalized({ en: "School", uk: "Школа" }, "uk")).toBe("Школа");
    expect(pickLocalized({ en: "School", uk: "" }, "uk")).toBe("School");
    expect(pickLocalized(null, "en")).toBe("");
  });
});
