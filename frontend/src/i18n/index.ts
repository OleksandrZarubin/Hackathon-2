/**
 * i18next bootstrap.
 *
 * - Supported languages: uk (default) and en.
 * - Choice persists in localStorage under `seac-lang`.
 * - <html lang> follows the active language (accessibility + hyphenation).
 */
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en";
import uk from "./uk";

export const SUPPORTED_LANGUAGES = ["uk", "en"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = "uk";
export const LANGUAGE_STORAGE_KEY = "seac-lang";

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

function readStoredLanguage(): Language {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(stored) ? stored : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

/** Normalises i18next's language string (e.g. "en-US") to a supported language. */
export function toLanguage(lng: string | undefined): Language {
  const base = lng?.split("-")[0];
  return isLanguage(base) ? base : DEFAULT_LANGUAGE;
}

export async function setLanguage(lng: Language): Promise<void> {
  await i18n.changeLanguage(lng);
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, lng);
  } catch {
    /* storage unavailable (private mode) — language still switches for the session */
  }
}

i18n.on("languageChanged", (lng) => {
  if (typeof document !== "undefined") document.documentElement.lang = toLanguage(lng);
});

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    uk: { translation: uk },
  },
  lng: readStoredLanguage(),
  fallbackLng: "en",
  supportedLngs: [...SUPPORTED_LANGUAGES],
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;
