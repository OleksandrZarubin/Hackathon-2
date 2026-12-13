import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getDemoToken, setDemoToken } from "../api/client";

/** Operator token for servers that enforce X-Demo-Token (kept for this tab only). */
export default function OperatorToken() {
  const { t } = useTranslation();
  const [value, setValue] = useState(() => getDemoToken() ?? "");
  const [saved, setSaved] = useState(() => !!getDemoToken());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setDemoToken(value.trim());
        setSaved(!!value.trim());
      }}
    >
      <h3>{t("demo.token.title")}</h3>
      <div className="inline-form">
        <div className="field">
          <label htmlFor="demo-token">{t("demo.token.label")}</label>
          <input id="demo-token" type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <button type="submit">{t("demo.token.save")}</button>
      </div>
      <p className="muted small">{saved ? t("demo.token.set") : t("demo.token.hint")}</p>
    </form>
  );
}
