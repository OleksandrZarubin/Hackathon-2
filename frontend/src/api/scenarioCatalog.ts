/**
 * Built-in scenario catalogue (the three MVP scenarios from PROJECT_CONTEXT).
 *
 * Used by the HTTP adapter only while the contract has no
 * `GET /api/v1/scenarios` endpoint. Remove once that endpoint lands.
 */
import type { ScenarioInfo } from "../types/api";

export const BUILTIN_SCENARIOS: readonly ScenarioInfo[] = [
  {
    id: "normal-day",
    name: { en: "Normal Day", uk: "Штатний день" },
    description: {
      en: "Typical weekday operations with solar generation.",
      uk: "Звичайний робочий день з генерацією СЕС.",
    },
    duration_minutes: 1440,
  },
  {
    id: "voltage-sag",
    name: { en: "Voltage Sag", uk: "Просадка напруги" },
    description: {
      en: "Brief grid voltage dip with automatic battery compensation.",
      uk: "Короткочасна просадка напруги з компенсацією від АКБ.",
    },
    duration_minutes: 60,
  },
  {
    id: "extended-outage",
    name: { en: "Extended Outage", uk: "Тривале відключення" },
    description: {
      en: "Prolonged grid outage triggering generator and battery management.",
      uk: "Тривале відключення мережі з включенням генератора та керуванням АКБ.",
    },
    duration_minutes: 480,
  },
];
