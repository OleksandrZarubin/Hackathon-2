/**
 * Application shell (design/main, design/demo): one header for every page.
 * "/" shows section links and the Demo button; application pages show the
 * screens and the settings gear. Below 1000 px the navigation is a burger menu.
 */
import { Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import gear from "../assets/gear.png";
import ApiModeBadge from "../components/ApiModeBadge";
import DemoLink from "../components/DemoLink";
import LanguageSwitcher from "../components/LanguageSwitcher";
import MockBanner from "../components/MockBanner";
import Modal from "../components/Modal";
import OperatorToken from "../components/OperatorToken";
import { LoadingState } from "../components/states";
import { useSlidingIndicator } from "../hooks/motion";
import type { AppMode } from "./appMode";
import { routesFor } from "./routes";

const MAIN_SECTIONS = ["about", "features", "how", "screens"] as const;
const order = (i: number) => ({ "--i": i }) as CSSProperties;

export default function AppLayout({ mode }: { mode: AppMode }) {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();
  const onMain = pathname === "/";
  // The Demo workspace keeps its width for the digital twin: the navigation is always a menu there.
  const compact = pathname === "/demo" && mode === "operator";
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const menuOpen = menuFor === pathname; // navigating away closes the menu
  const navRef = useSlidingIndicator<HTMLElement>("a.active", `${pathname}|${i18n.language}`);

  const burger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    navRef.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMenuFor(null);
      burger.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen, navRef]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t("app.skipToContent")}
      </a>
      <header className={`app-header ${compact ? "app-header--compact" : ""}`}>
        <div className="app-header__inner">
          <Link to="/" className="app-brand" title={t("app.fullName")}>
            {t("app.brand")}
          </Link>
          {compact && <p className="app-header__page">{t("workspace.title")}</p>}
          <nav ref={navRef} id="app-nav" aria-label={t("nav.label")} className={`app-nav ${menuOpen ? "app-nav--open" : ""}`}>
            {onMain
              ? MAIN_SECTIONS.map((s, i) => (
                  <a key={s} href={`#${s}`} style={order(i)} onClick={() => setMenuFor(null)}>
                    {t(`main.nav.${s}`)}
                  </a>
                ))
              : routesFor(mode).map((r, i) => (
                  <NavLink key={r.navKey} to={r.navTo} style={order(i)} onClick={() => setMenuFor(null)}>
                    {t(`nav.${r.navKey}`)}
                  </NavLink>
                ))}
            {compact && (
              <>
                <button
                  type="button"
                  className="app-nav__settings"
                  onClick={() => {
                    setMenuFor(null);
                    setSettings(true);
                  }}
                >
                  {t("settings.title")}
                </button>
                <p className="app-nav__help muted small">{t("workspace.help")}</p>
              </>
            )}
          </nav>
          <div className="app-header__tools">
            {mode === "public" && <span className="mode-badge">{t("appMode.public")}</span>}
            {!onMain && <ApiModeBadge />}
            <LanguageSwitcher />
            {onMain ? (
              <DemoLink mode={mode} className={`button button--primary arrow-link ${mode === "public" ? "hide-narrow" : ""}`} />
            ) : compact ? null : (
              <button type="button" className="button--icon" aria-label={t("settings.title")} title={t("settings.title")} onClick={() => setSettings(true)}>
                <img src={gear} alt="" className="gear" />
              </button>
            )}
            <button ref={burger} type="button" className="button--icon burger" aria-label={t(menuOpen ? "nav.close" : "nav.open")} aria-expanded={menuOpen} aria-controls="app-nav" onClick={() => setMenuFor(menuOpen ? null : pathname)}>
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>
      {menuOpen && <div className="app-scrim" onClick={() => setMenuFor(null)} />}
      {!onMain && <MockBanner />}
      <main id="main" className={`app-main ${onMain || pathname === "/demo" ? "app-main--wide" : ""}`}>
        {/* Keyed by section: a short entrance per screen, no remount inside one. */}
        <div key={pathname.split("/")[1]} className="page-enter">
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <footer className="app-footer muted">{t("app.simulationNotice")}</footer>

      <Modal open={settings} onClose={() => setSettings(false)} title={t("settings.title")}>
        <div className="row-between">
          <span>{t("language.label")}</span>
          <LanguageSwitcher />
        </div>
        <div className="row-between">
          <span>{t("apiMode.label")}</span>
          <ApiModeBadge />
        </div>
        {mode === "operator" && <OperatorToken />}
      </Modal>
    </div>
  );
}
