import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { AppMode } from "../app/appMode";

/** Entry to the working demo; public mode has no Demo, so it leads to the status board. */
export default function DemoLink({ mode, className, long }: { mode: AppMode; className: string; long?: boolean }) {
  const { t } = useTranslation();
  const demo = mode === "operator";
  return (
    <Link to={demo ? "/demo" : "/status"} className={className}>
      {demo ? t(long ? "main.launch" : "main.demo") : t("nav.resident")}
      <span className="arrow" aria-hidden="true">
        ↗
      </span>
    </Link>
  );
}
