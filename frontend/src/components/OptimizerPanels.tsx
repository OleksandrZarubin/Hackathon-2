/**
 * Forecast & optimization panels (backend B3/B4). Each takes optional data
 * in the view-model shapes of domain/optimizer.ts; `undefined` means the
 * backend does not provide it yet and the panel says so. Nothing is
 * computed or invented here.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { formatHours, formatPercent } from "../domain/format";
import { baselineVsSeac, limitingResource, safePlan, type PlanAction, type ResourceAutonomy, type Strategy } from "../domain/optimizer";
import { useLocalized } from "../i18n/localized";
import type { ConsumerState, LocalizedText, SavedPlan } from "../types/api";
import PlaceholderPanel from "./PlaceholderPanel";
import { ErrorState } from "./states";

const Hours = ({ value }: { value: number | null }) => {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  return <>{value === null ? t("common.notAvailable") : formatHours(value, lang, t)}</>;
};

export function ResourceAutonomyPanel({ items }: { items?: ResourceAutonomy[] }) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  if (!items) return <PlaceholderPanel title={t("optimizer.resourceAutonomy")} reason={t("optimizer.pendingForecast")} />;
  const limiting = limitingResource(items);
  return (
    <section className="card" aria-label={t("optimizer.resourceAutonomy")}>
      <h3 className="card__title">{t("optimizer.resourceAutonomy")}</h3>
      {items.length === 0 ? (
        <p className="muted">{t("optimizer.noDepletion")}</p>
      ) : (
        <table className="table table--compact">
          <thead>
            <tr>
              <th scope="col">{t("optimizer.resource")}</th>
              <th scope="col">{t("optimizer.hoursToReserve")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.resourceId} className={r === limiting ? "row--attention" : undefined}>
                <th scope="row">
                  {loc(r.name)} {r === limiting && <span className="live-chip">{t("optimizer.limiting")}</span>}
                </th>
                <td>
                  <Hours value={r.hours} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function LimitingResourceCard({ items }: { items?: ResourceAutonomy[] }) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  if (!items) return <PlaceholderPanel title={t("optimizer.limitingResource")} reason={t("optimizer.pendingForecast")} />;
  const limiting = limitingResource(items);
  return (
    <section className="card" aria-label={t("optimizer.limitingResource")}>
      <h3 className="card__title">{t("optimizer.limitingResource")}</h3>
      {limiting ? (
        <>
          <p className="hero-card__value">{loc(limiting.name)}</p>
          <p className="muted">
            {t("optimizer.reachesReserveIn")} <Hours value={limiting.hours} />
          </p>
        </>
      ) : (
        <p className="muted">{t("optimizer.noDepletion")}</p>
      )}
    </section>
  );
}

export function OptimizationPlanPanel({ plan, recommendations, consumers }: { plan?: PlanAction[]; recommendations?: LocalizedText[]; consumers?: ConsumerState[] }) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  if (!plan) return <PlaceholderPanel title={t("optimizer.plan")} reason={t("optimizer.pendingOptimizer")} />;
  const { actions, blocked } = safePlan(plan, consumers);
  return (
    <section className="card" aria-label={t("optimizer.plan")}>
      <h3 className="card__title">{t("optimizer.plan")}</h3>
      {actions.length === 0 ? (
        <p className="muted">{t("optimizer.noActions")}</p>
      ) : (
        <ol className="plain-list">
          {actions.map((a) => (
            <li key={`${a.consumerId}-${a.action}`}>
              <strong>{t(`optimizer.action.${a.action}`)}</strong> {loc(a.consumerName)}
              {a.priority && <span className="muted small"> · {t(`priority.${a.priority}`)}</span>}
              {a.reason && <span className="muted small"> — {loc(a.reason)}</span>}
            </li>
          ))}
        </ol>
      )}
      {blocked.length > 0 && <p className="text-critical small">{t("optimizer.blockedCritical", { ids: blocked.join(", ") })}</p>}
      <h4>{t("optimizer.recommended")}</h4>
      {recommendations && recommendations.length > 0 ? (
        <ul className="plain-list">
          {recommendations.map((r, i) => (
            <li key={i}>{loc(r)}</li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{t("optimizer.noRecommendations")}</p>
      )}
    </section>
  );
}

export function StrategyComparisonPanel({ strategies }: { strategies?: Strategy[] }) {
  const { t } = useTranslation();
  const { lang, loc } = useLocalized();
  if (!strategies) return <PlaceholderPanel title={t("optimizer.strategies")} reason={t("optimizer.pendingOptimizer")} />;
  const pair = baselineVsSeac(strategies);
  return (
    <section className="card" aria-label={t("optimizer.strategies")}>
      <h3 className="card__title">{t("optimizer.strategies")}</h3>
      <table className="table table--compact">
        <thead>
          <tr>
            <th scope="col">{t("optimizer.strategy")}</th>
            <th scope="col">{t("optimizer.autonomy")}</th>
            <th scope="col">{t("optimizer.criticalServed")}</th>
          </tr>
        </thead>
        <tbody>
          {strategies.map((s) => (
            <tr key={s.id}>
              <th scope="row">
                {loc(s.name)} {s.baseline && <span className="muted small">({t("optimizer.baseline")})</span>}
              </th>
              <td>
                <Hours value={s.autonomyHours} />
              </td>
              <td>{s.criticalServed === null ? t("common.notAvailable") : formatPercent(s.criticalServed, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h4>{t("optimizer.baselineVsSeac")}</h4>
      {pair ? (
        <dl className="kpis">
          <div>
            <dt>{t("optimizer.baseline")}</dt>
            <dd>
              <Hours value={pair.baseline.autonomyHours} />
            </dd>
          </div>
          <div>
            <dt>SEAC · {loc(pair.seac.name)}</dt>
            <dd>
              <Hours value={pair.seac.autonomyHours} />
            </dd>
          </div>
        </dl>
      ) : (
        <p className="muted small">{t("optimizer.noBaseline")}</p>
      )}
    </section>
  );
}

/**
 * Operator confirmation of a plan → POST /simulation/plan/save (existing
 * contract). Safety S-4: this only writes the plan to the journal; it does
 * not change the simulation or any equipment.
 */
export function PlanConfirmation({ plan, consumers }: { plan?: PlanAction[]; consumers?: ConsumerState[] }) {
  const { t } = useTranslation();
  const [state, setState] = useState<{ busy: boolean; saved: SavedPlan | null; error: unknown }>({ busy: false, saved: null, error: null });
  const actions = plan ? safePlan(plan, consumers).actions : [];

  const confirm = async () => {
    setState({ busy: true, saved: null, error: null });
    try {
      const saved = await api.savePlan(actions.map((a) => ({ consumer_id: a.consumerId, action: a.action, priority_rank: a.priorityRank })));
      setState({ busy: false, saved, error: null });
    } catch (error) {
      setState({ busy: false, saved: null, error });
    }
  };

  return (
    <section className="card" aria-label={t("optimizer.confirmation")}>
      <h3 className="card__title">{t("optimizer.confirmation")}</h3>
      <p className="muted small">{t("optimizer.journalOnly")}</p>
      <button type="button" className="button--primary" disabled={!plan || actions.length === 0 || state.busy} aria-busy={state.busy} onClick={() => void confirm()}>
        {state.busy ? t("optimizer.confirming") : t("optimizer.confirm")}
      </button>
      {!plan && <p className="muted small">{t("optimizer.noPlanYet")}</p>}
      {state.saved && <p className="small" role="status">{t("optimizer.confirmed", { id: state.saved.plan_id })}</p>}
      {state.error ? <ErrorState error={state.error} inline /> : null}
    </section>
  );
}
