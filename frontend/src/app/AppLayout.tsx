/**
 * Application shell: header with navigation, language toggle and data-source
 * badge; page content via <Outlet/>. Temporary neutral styling until the
 * designer's mockups arrive (F5).
 */
import { Suspense } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ApiModeBadge from "../components/ApiModeBadge";
import LanguageSwitcher from "../components/LanguageSwitcher";
import MockBanner from "../components/MockBanner";
import type { AppMode } from "./appMode";
import { routesFor } from "./routes";

export default function AppLayout({ mode }: { mode: AppMode }) {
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
          {routesFor(mode).map((r) => (
            <NavLink key={r.navKey} to={r.navTo} end={r.end}>
              {t(`nav.${r.navKey}`)}
            </NavLink>
          ))}
        </nav>
        <div className="app-header__tools">
          {mode === "public" && <span className="mode-badge">{t("appMode.public")}</span>}
          <ApiModeBadge />
          <LanguageSwitcher />
        </div>
      </header>
      <MockBanner />
      <main id="main" className="app-main">
        <Suspense fallback={<p className="muted" role="status">{t("common.loading")}</p>}>
          <Outlet />
        </Suspense>
      </main>
      <footer className="app-footer muted">{t("app.simulationNotice")}</footer>
    </div>
  );
}
