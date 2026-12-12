import { useId } from "react";
import { useTranslation } from "react-i18next";
import { formatHours } from "../domain/format";
import { TARGET_HORIZONS } from "../domain/optimizer";
import type { Optimizer } from "../hooks/useOptimizer";
import { useLocalized } from "../i18n/localized";

/** Target autonomy used by both the plan and the comparison. */
export default function TargetSelect({ opt }: { opt: Optimizer }) {
  const { t } = useTranslation();
  const { lang } = useLocalized();
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{t("optimizer.targetLabel")}</label>
      <select id={id} value={opt.target} onChange={(e) => opt.setTarget(Number(e.target.value))}>
        {TARGET_HORIZONS.map((m) => (
          <option key={m} value={m}>
            {formatHours(m / 60, lang, t)}
          </option>
        ))}
      </select>
    </div>
  );
}
