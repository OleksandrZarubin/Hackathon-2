/**
 * Locale-aware number, unit and time formatting.
 * Units arrive from the backend as symbols ("kW", "L", "degC"); known ones
 * are translated via `units.*`, unknown ones are shown as-is.
 */
import type { TFunction } from "i18next";
import type { Language } from "../i18n";

const LOCALE: Record<Language, string> = { en: "en-GB", uk: "uk-UA" };
export const localeOf = (lang: Language) => LOCALE[lang];

/** Unit symbol → key under `units.*`. */
const UNIT_KEYS: Record<string, string> = {
  kw: "kW",
  kwh: "kWh",
  w: "W",
  v: "V",
  a: "A",
  l: "L",
  "l/day": "LPerDay",
  "l/min": "LPerMin",
  "m³": "m3",
  m3: "m3",
  "°c": "degC",
  degc: "degC",
  "%": "percent",
  mbps: "Mbps",
  h: "h",
  min: "min",
  s: "s",
};

export function unitLabel(unit: string, t: TFunction): string {
  const key = UNIT_KEYS[unit.trim().toLowerCase()];
  return key ? t(`units.${key}` as "units.kW") : unit;
}

export function formatNumber(value: number, lang: Language, maxFractionDigits = 1): string {
  return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: maxFractionDigits }).format(value);
}

export function formatQuantity(value: number, unit: string, lang: Language, t: TFunction, maxFractionDigits = 1): string {
  const u = unitLabel(unit, t);
  return u === "%" ? `${formatNumber(value, lang, maxFractionDigits)}%` : `${formatNumber(value, lang, maxFractionDigits)} ${u}`;
}

export function formatPercent(ratio: number, lang: Language): string {
  return new Intl.NumberFormat(LOCALE[lang], { style: "percent", maximumFractionDigits: 0 }).format(ratio);
}

export function formatDateTime(iso: string | number | Date, lang: Language): string {
  const d = typeof iso === "number" ? new Date(iso * 1000) : new Date(iso);
  return d.toLocaleString(LOCALE[lang], { dateStyle: "short", timeStyle: "short" });
}

export function formatClock(d: Date | number, lang: Language, withSeconds = true): string {
  const date = typeof d === "number" ? new Date(d * 1000) : d;
  return date.toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}) });
}

/** Simulated minutes → "D d HH:MM"-style localized duration. */
export function formatSimTime(minutes: number, t: TFunction): string {
  const total = Math.max(0, Math.floor(minutes));
  const d = Math.floor(total / 1440);
  const h = Math.floor((total % 1440) / 60);
  const m = total % 60;
  const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return d > 0 ? t("time.daysClock", { days: d, clock: hhmm }) : hhmm;
}

/** Hours → "28.5 h" / "28,5 год"; ≥ 48 h also shows days. */
export function formatHours(hours: number, lang: Language, t: TFunction): string {
  const h = formatQuantity(hours, "h", lang, t);
  return hours >= 48 ? `${h} (${t("time.daysShort", { value: formatNumber(hours / 24, lang) })})` : h;
}
