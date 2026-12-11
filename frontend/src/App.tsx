/**
 * App shell — routing and language toggle.
 * Layout and design will be replaced once designer delivers mockups.
 */
import { Suspense, lazy } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";

const ResidentPage = lazy(() => import("./pages/resident/ResidentPage"));
const DispatcherPage = lazy(() => import("./pages/dispatcher/DispatcherPage"));
const AnalyticsPage = lazy(() => import("./pages/analytics/AnalyticsPage"));
const EventsPage = lazy(() => import("./pages/events/EventsPage"));
const DemoPage = lazy(() => import("./pages/demo/DemoPage"));

function LangToggle() {
  const { i18n } = useTranslation();
  const toggle = () => {
    const next = i18n.language === "uk" ? "en" : "uk";
    i18n.changeLanguage(next);
    localStorage.setItem("seac-lang", next);
  };
  return (
    <button onClick={toggle} style={{ marginLeft: "1rem", cursor: "pointer" }}>
      {i18n.language === "uk" ? "EN" : "УК"}
    </button>
  );
}

export default function App() {
  const { t } = useTranslation();
  return (
    <BrowserRouter>
      <nav style={{ padding: "0.5rem 1rem", borderBottom: "1px solid #ccc", display: "flex", gap: "1rem", alignItems: "center" }}>
        <strong>SEAC</strong>
        <Link to="/">{t("nav.resident")}</Link>
        <Link to="/dispatcher">{t("nav.dispatcher")}</Link>
        <Link to="/analytics">{t("nav.analytics")}</Link>
        <Link to="/events">{t("nav.events")}</Link>
        <Link to="/demo">{t("nav.demo")}</Link>
        <LangToggle />
      </nav>
      <Suspense fallback={<div style={{ padding: "2rem" }}>Loading…</div>}>
        <Routes>
          <Route path="/" element={<ResidentPage />} />
          <Route path="/dispatcher" element={<DispatcherPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/analytics/:objectId" element={<AnalyticsPage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/demo" element={<DemoPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
