import type { ReactElement } from "react";

/** Origine d'une entrée du Planning. */
export type PlanSource = "github" | "calendar" | "pattern" | "absence" | "kimai" | "manual";

export const SOURCE_LABEL: Record<PlanSource, string> = {
  github: "GitHub",
  calendar: "Google Agenda",
  pattern: "Pattern",
  absence: "Absence",
  kimai: "Déjà dans Kimai",
  manual: "Saisie manuelle",
};

const PATHS: Record<PlanSource, ReactElement> = {
  // Branche git
  github: (
    <>
      <circle cx="6" cy="5.5" r="2" />
      <circle cx="6" cy="18.5" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 7.5v9M18 10c0 4-6 3.5-11 7" />
    </>
  ),
  // Calendrier
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v3.5M16 3v3.5" />
    </>
  ),
  // Boucle (récurrent)
  pattern: (
    <>
      <path d="M17 3.5l3 3-3 3" />
      <path d="M4 11.5v-1a4 4 0 0 1 4-4h12" />
      <path d="M7 20.5l-3-3 3-3" />
      <path d="M20 12.5v1a4 4 0 0 1-4 4H4" />
    </>
  ),
  // Lune (absence)
  absence: <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />,
  // Coche (déjà saisi)
  kimai: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.5 12.2l2.4 2.4 4.6-4.9" />
    </>
  ),
  // Crayon
  manual: <path d="M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10L4 20z" />,
};

/** Petite icône linéaire de la source d'une entrée (couleur = currentColor). */
export default function SourceIcon({ source, size = 14 }: { source: PlanSource; size?: number }) {
  return (
    <svg
      className="source-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[source]}
    </svg>
  );
}

/** Triangle d'alerte. */
export function WarningIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M10.3 4.2L2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5M12 17.2v.3" />
    </svg>
  );
}
