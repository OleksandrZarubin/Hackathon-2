import { useTranslation } from "react-i18next";
import { getApiMode } from "../api/client";

/** Shows which data source is active, so demo viewers know mock vs live. */
export default function ApiModeBadge() {
  const { t } = useTranslation();
  const mode = getApiMode();
  return (
    <span className={`api-mode api-mode--${mode}`} title={t("apiMode.label")} data-testid="api-mode">
      {t(`apiMode.${mode}`)}
    </span>
  );
}
