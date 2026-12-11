/**
 * Application shell: header with navigation, language toggle and data-source
 * badge; page content via <Outlet/>. Temporary neutral styling until the
 * designer's mockups arrive (F5).
 */
import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ApiModeBadge from "../components/ApiModeBadge";
import LanguageToggle from "../components/LanguageToggle";
import { NAV_ROUTES } from "./routes";

export default function AppLayout() {
  const { t } = useTranslation();
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t("app.skipToContent")}
      </a>
      <header className="app-header">
        <div className="app-brand" title={t("app.fullName")}>
          <strong>{t("app.name")}</strong>
          <span className="app-brand__full">{t("app.fullName")}</span>
        </div>
        <nav aria-label={t("nav.label")} className="app-nav">
          {NAV_ROUTES.map((r) => (
            <NavLink key={r.navKey} to={r.navTo} end={r.end}>
              {t(`nav.${r.navKey}`)}
            </NavLink>
          ))}
        </nav>
        <div className="app-header__tools">
          <ApiModeBadge />
          <LanguageToggle />
        </div>
      </header>
      <main id="main" className="app-main">
        <Suspense fallback={<p className="muted" role="status">{t("common.loading")}</p>}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="app-footer muted">{t("app.simulationNotice")}</footer>
    </div>
  );
}
