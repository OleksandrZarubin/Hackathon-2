import { useId } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { useApiQuery } from "../hooks/useApiQuery";
import { useLocalized } from "../i18n/localized";

interface Props {
  value: string | null;
  onChange: (id: string) => void;
  /** Adds an "All objects" option with value "". */
  allowAll?: boolean;
  label?: string;
  disabled?: boolean;
}

/** Object picker fed by the API — never a hard-coded list. */
export default function ObjectSelector({ value, onChange, allowAll, label, disabled }: Props) {
  const { t } = useTranslation();
  const { loc } = useLocalized();
  const id = useId();
  const objects = useApiQuery(() => api.listObjects(), []);

  return (
    <div className="field">
      <label htmlFor={id}>{label ?? t("objectSelector.label")}</label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled || (!objects.data && !allowAll)} aria-busy={objects.loading}>
        {allowAll ? <option value="">{t("objectSelector.all")}</option> : !value && <option value="">{objects.loading ? t("common.loading") : t("objectSelector.placeholder")}</option>}
        {objects.data?.map((o) => (
          <option key={o.id} value={o.id}>
            {loc(o.name)} — {t(`common.status.${o.status}`)}
          </option>
        ))}
      </select>
      {objects.error && !objects.data ? <span className="field__error">{t("objectSelector.error")}</span> : null}
    </div>
  );
}
