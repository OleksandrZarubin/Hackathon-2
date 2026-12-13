/**
 * Main page (design/main): hero with the product name and the building,
 * then what SEAC does, how it works and the list of screens. No API calls and
 * no measured results: the small animations are labelled as illustrative.
 */
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { AppMode } from "../../app/appMode";
import { routesFor } from "../../app/routes";
import building from "../../assets/building.webp";
import DemoLink from "../../components/DemoLink";
import Reveal from "../../components/Reveal";
import LivingField from "../../components/scene/LivingField";
import "../../styles/main.css";
import FeatureArt, { type FeatureId } from "./FeatureArt";

const FEATURES: FeatureId[] = ["monitoring", "scenarios", "forecast", "optimizer", "anomaly", "safety"];
const STEPS = ["s1", "s2", "s3", "s4"] as const;
const at = (i: number) => ({ "--i": i }) as CSSProperties;

export default function MainPage({ mode }: { mode: AppMode }) {
  const { t } = useTranslation();
  return (
    <div className="landing">
      <section className="hero">
        <div className="hero__card hero__text stagger">
          <LivingField variant="card" />
          <h1 style={at(0)}>{t("main.title")}</h1>
          <p className="hero__lead" style={at(2)}>
            {t("main.lead")}
          </p>
          <div className="hero__buttons" style={at(4)}>
            <DemoLink mode={mode} long className="button button--primary arrow-link" />
            <a href="#about" className="button">
              {t("main.aboutButton")}
            </a>
          </div>
          <p className="muted" style={at(5)}>
            {t("main.place")}
          </p>
        </div>
        <div className="hero__card hero__visual">
          <div className="hero__scene">
            <LivingField variant="building" />
            <img src={building} alt={t("main.imageAlt")} width={1290} height={1110} fetchPriority="high" />
          </div>
        </div>
      </section>

      <section id="about" className="landing__section about">
        <Reveal>
          <h2>{t("main.about.title")}</h2>
        </Reveal>
        <Reveal index={1}>
          <p>{t("main.about.text1")}</p>
          <p>{t("main.about.text2")}</p>
        </Reveal>
      </section>

      <section id="features" className="landing__section">
        <Reveal>
          <h2>{t("main.features.title")}</h2>
        </Reveal>
        <div className="features">
          {FEATURES.map((id, i) => (
            <Reveal key={id} index={i % 3} className="feature">
              <FeatureArt id={id} />
              <h3>{t(`main.features.${id}.title`)}</h3>
              <p className="muted">{t(`main.features.${id}.text`)}</p>
            </Reveal>
          ))}
        </div>
        <p className="muted small">{t("main.illustration")}</p>
      </section>

      <section id="how" className="landing__section">
        <Reveal>
          <h2>{t("main.how.title")}</h2>
        </Reveal>
        <ol className="steps">
          {STEPS.map((id, i) => (
            <li key={id}>
              <Reveal index={i}>
                <h3>{t(`main.how.${id}.title`)}</h3>
                <p className="muted">{t(`main.how.${id}.text`)}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>

      <section id="screens" className="landing__section">
        <Reveal>
          <h2>{t("main.screens.title")}</h2>
        </Reveal>
        <ul className="screens">
          {routesFor(mode).map((r) => (
            <li key={r.navKey}>
              <Link to={r.navTo} className="arrow-link">
                <strong>{t(`nav.${r.navKey}`)}</strong>
                <span className="muted">{t(`main.screens.${r.navKey}`)}</span>
                <span className="arrow" aria-hidden="true">
                  ↗
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
