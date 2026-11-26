import type { ReactNode } from "react";

/** Petite icône « ? » qui affiche une aide au survol (et au focus clavier). */
export default function HelpTip({ children, label = "Aide" }: { children: ReactNode; label?: string }) {
  return (
    <span className="help-tip" tabIndex={0} role="button" aria-label={label}>
      <span className="help-tip-icon" aria-hidden>
        ?
      </span>
      <span className="help-tip-bubble" role="tooltip">
        {children}
      </span>
    </span>
  );
}
