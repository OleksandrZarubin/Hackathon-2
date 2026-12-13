/**
 * Helpers for backend-provided bilingual text (`LocalizedText`).
 * The backend never sends single-language strings; the UI picks the
 * variant matching the active i18next language.
 */
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import type { LocalizedText } from "../types/api";
import { toLanguage, type Language } from "./index";

export function pickLocalized(text: LocalizedText | null | undefined, lang: Language): string {
  if (!text) return "";
  return text[lang] || text.en || text.uk || "";
}

/** Returns the active language and a stable `(text) => string` picker. */
export function useLocalized() {
  const { i18n } = useTranslation();
  const lang = toLanguage(i18n.resolvedLanguage ?? i18n.language);
  const loc = useCallback((text: LocalizedText | null | undefined) => pickLocalized(text, lang), [lang]);
  return { lang, loc };
}
