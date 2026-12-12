/** Forecast & optimization of the active run on the Analytics page (logic: hooks/useOptimizer). */
import { useTranslation } from "react-i18next";
import { LimitingResourceCard, OptimizationPlanPanel, PlanConfirmation, ResourceAutonomyPanel, StrategyComparisonPanel } from "../../components/OptimizerPanels";
import TargetSelect from "../../components/TargetSelect";
import { useOptimizer } from "../../hooks/useOptimizer";
import type { RuntimeStateResponse } from "../../types/api";

interface Props {
  objectId: string;
  /** This object is the active simulation run. */
  active: boolean;
  runtime: RuntimeStateResponse | null;
}

export default function OptimizerSection({ objectId, active, runtime }: Props) {
  const { t } = useTranslation();
  const opt = useOptimizer(objectId, active, runtime);

  return (
    <section className="section" aria-labelledby="an-optimizer">
      <h3 id="an-optimizer">{t("optimizer.title")}</h3>
      {opt.enabled && (
        <div className="inline-form">
          <TargetSelect opt={opt} />
        </div>
      )}
      <div className="card-grid card-grid--wide">
        <LimitingResourceCard state={opt.forecast} />
        <ResourceAutonomyPanel state={opt.forecast} />
        <OptimizationPlanPanel
          state={opt.plan}
          consumerNames={opt.consumerNames}
          actions={
            opt.enabled && (
              <button type="button" disabled={opt.plan.loading} aria-busy={opt.plan.loading} onClick={() => void opt.computePlan()}>
                {opt.plan.data ? t("optimizer.recompute") : t("optimizer.computePlan")}
              </button>
            )
          }
        />
        <StrategyComparisonPanel
          state={opt.comparison}
          actions={
            opt.enabled && (
              <button type="button" disabled={opt.comparison.loading} aria-busy={opt.comparison.loading} onClick={() => void opt.compare()}>
                {t("optimizer.compare")}
              </button>
            )
          }
        />
        <PlanConfirmation plan={opt.enabled ? opt.plan.data : null} />
      </div>
    </section>
  );
}
