import { useRef, type ReactNode } from "react";
import { useInView } from "../hooks/motion";

/** Fades its content in once, the first time it scrolls into view. `index` staggers siblings. */
export default function Reveal({ children, index = 0, className = "" }: { children: ReactNode; index?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });
  return (
    <div ref={ref} className={`reveal ${seen ? "is-visible" : ""} ${className}`} style={{ "--i": index } as React.CSSProperties}>
      {children}
    </div>
  );
}
