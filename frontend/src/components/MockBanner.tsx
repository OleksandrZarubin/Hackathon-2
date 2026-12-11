import { useTranslation } from "react-i18next";
import { getApiMode } from "../api/client";

/** Persistent notice that all figures are demo data, shown only in mock mode. */
export default function MockBanner() {
  const { t } = useTranslation();
  if (getApiMode() !== "mock") return null;
  return (
    <div className="mock-banner" role="note">
      <strong>{t("apiMode.mock")}</strong> — {t("apiMode.mockNotice")}
    </div>
  );
}
