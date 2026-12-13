/**
 * Collapsible side panel of the Demo workspace. Collapsing only hides the
 * content: it stays mounted, so selections, results and polling are untouched.
 */
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

export default function SidePanel({ side, open, onToggle, children }: { side: "left" | "right"; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const name = side === "left" ? "controls" : "analytics";
  const id = `demo-${name}`;
  const label = t(`workspace.panel.${open ? "hide" : "show"}.${name}`);
  return (
    <aside className={`demo-panel demo-panel--${side}`} aria-label={t(`workspace.panel.${name}`)}>
      <button type="button" className="demo-panel__toggle" aria-expanded={open} aria-controls={id} aria-label={label} title={label} onClick={onToggle}>
        <span aria-hidden="true">{(side === "left") === open ? "«" : "»"}</span>
      </button>
      <div id={id} className="demo-panel__body" hidden={!open}>
        {children}
      </div>
    </aside>
  );
}
