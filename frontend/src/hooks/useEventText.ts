import { useTranslation } from "react-i18next";
import { useLocalized } from "../i18n/localized";
import type { LocalizedText } from "../types/api";

/** Localized text for an event reason code; falls back to the backend's bilingual message. */
export function useEventText() {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  return (code: string, message: LocalizedText) => t(`eventCode.${code}`, { defaultValue: loc(message) });
}
