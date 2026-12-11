import { useTranslation } from "react-i18next";
import { SUPPORTED_LANGUAGES, setLanguage, toLanguage } from "../i18n";

/** EN / UK switcher. Persists the choice (see i18n/index.ts). */
export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const active = toLanguage(i18n.resolvedLanguage ?? i18n.language);

  return (
    <div className="lang-toggle" role="group" aria-label={t("language.label")}>
      {SUPPORTED_LANGUAGES.map((lng) => (
        <button
          key={lng}
          type="button"
          lang={lng}
          aria-pressed={active === lng}
          title={t(`language.${lng}`)}
          onClick={() => void setLanguage(lng)}
        >
          {lng.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
