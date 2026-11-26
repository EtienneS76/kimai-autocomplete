import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MIN_LOADING_MS, overlayVisible } from "../lib/minDuration";

export type SyncSource = "kimai" | "github" | "agenda";

interface Props {
  loading: boolean;
  /** Rien à montrer encore (semaine jamais synchronisée) : squelette sous le voile. */
  empty?: boolean;
  /** Sous-texte (étape) ; par défaut, la liste des sources lues. */
  label?: string;
  /** Sources lues pendant cette synchronisation (animation et texte). */
  sources?: SyncSource[];
  children: ReactNode;
  className?: string;
}

const SOURCE_TEXT: Record<SyncSource, string> = { kimai: "Kimai", github: "GitHub", agenda: "Agenda" };

/**
 * Pendant une synchro : le contenu est bloqué (aria-busy) et un overlay couvre toute la zone de
 * contenu à droite du menu, avec une animation des sources qui convergent vers l'appli.
 * Affiché au moins 400 ms (pas de flash), fondu d'entrée / sortie, role=status (aucun focus piégé).
 */
export default function LoadingOverlay({ loading, empty, label, sources = ["kimai", "github", "agenda"], children, className }: Props) {
  const shownAt = useRef<number | null>(null);
  const [, force] = useState(0);
  if (loading && shownAt.current === null) shownAt.current = Date.now();
  const visible = overlayVisible(loading, shownAt.current, Date.now());
  useEffect(() => {
    if (loading || shownAt.current === null) return;
    const left = MIN_LOADING_MS - (Date.now() - shownAt.current);
    const t = window.setTimeout(() => {
      shownAt.current = null;
      force((n) => n + 1);
    }, Math.max(0, left));
    return () => window.clearTimeout(t);
  }, [loading]);

  const text = label ?? `Lecture de ${sources.map((s) => SOURCE_TEXT[s]).join(", ").replace(/, ([^,]*)$/, " et $1")}…`;
  return (
    <div className={`loading-host${className ? ` ${className}` : ""}`} aria-busy={visible}>
      {visible && empty ? <div className="skeleton" aria-hidden /> : children}
      {visible && <SyncScreen text={text} sources={sources} />}
    </div>
  );
}

/** Overlay plein contenu (zone à droite du menu), rendu dans <body> en position fixe. */
function SyncScreen({ text, sources }: { text: string; sources: SyncSource[] }) {
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const main = document.querySelector<HTMLElement>("main.content");
      const r = main?.getBoundingClientRect();
      if (r) setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  return createPortal(
    <div className="sync-screen" role="status" aria-live="polite" style={rect ?? { inset: 0 }}>
      <SyncAnimation sources={sources} />
      <strong className="sync-title">Synchronisation en cours</strong>
      <span className="sync-sub">{text}</span>
    </div>,
    document.body,
  );
}

/**
 * Les données arrivent de GitHub et de l'Agenda (à gauche) en petits paquets le long de courbes,
 * se rangent en cartes dans les 5 colonnes de jours du Récapitulatif, puis partent vers Kimai (à droite).
 */
function SyncAnimation({ sources }: { sources: SyncSource[] }) {
  const has = (s: SyncSource) => sources.includes(s);
  const cols = [0, 1, 2, 3, 4];
  const colX = (i: number) => 112 + i * 22;
  const flows = [
    has("github") && { id: "github", d: "M52 46 C 85 46, 95 78, 156 92", color: "var(--src-github)" },
    has("agenda") && { id: "agenda", d: "M52 154 C 85 154, 95 122, 156 108", color: "var(--src-calendar)" },
    has("kimai") && { id: "kimai", d: "M222 100 C 240 100, 248 100, 268 100", color: "var(--src-kimai)" },
  ].filter(Boolean) as { id: string; d: string; color: string }[];
  return (
    <svg className="sync-anim" viewBox="0 0 320 200" width="320" height="200" aria-hidden>
      {flows.map((f) => (
        <g key={f.id}>
          <path className="sync-link" d={f.d} style={{ stroke: f.color }} />
          {[0, 0.5, 1, 1.5].map((delay) => (
            <rect key={delay} className="sync-packet" x="-3.5" y="-2.5" width="7" height="5" rx="1.5" style={{ fill: f.color }}>
              <animateMotion dur="2s" begin={`${delay}s`} repeatCount="indefinite" path={f.d} rotate="auto" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.25 1" />
            </rect>
          ))}
        </g>
      ))}

      {/* Maquette du Récapitulatif : 5 colonnes de jours qui se remplissent de cartes */}
      <g className="sync-board">
        <rect x="104" y="40" width="122" height="120" rx="10" className="sync-board-bg" />
        {cols.map((i) => (
          <g key={i}>
            <rect x={colX(i)} y="50" width="18" height="100" rx="4" className="sync-col" />
            {[0, 1, 2, 3].map((j) => (
              <rect
                key={j}
                x={colX(i) + 2}
                y={136 - j * 21}
                width="14"
                height="17"
                rx="3"
                className={`sync-card c${(i + j) % 3}`}
                style={{ animationDelay: `${(i * 4 + j) * 0.09}s` }}
              />
            ))}
          </g>
        ))}
      </g>

      {/* Sources (gauche) et Kimai (droite) */}
      {has("github") && (
        <g className="sync-node" transform="translate(36 46)">
          <circle className="sync-node-bg" r="17" style={{ stroke: "var(--src-github)" }} />
          <g className="sync-node-icon" style={{ stroke: "var(--src-github)" }}>
            <circle cx="-4" cy="-6" r="2.2" />
            <circle cx="-4" cy="7" r="2.2" />
            <circle cx="5" cy="-3" r="2.2" />
            <path d="M-4 -3.8v8.6M5 -0.8c0 4-6 3.5-8.5 6.5" />
          </g>
        </g>
      )}
      {has("agenda") && (
        <g className="sync-node" transform="translate(36 154)">
          <circle className="sync-node-bg" r="17" style={{ stroke: "var(--src-calendar)" }} />
          <g className="sync-node-icon" style={{ stroke: "var(--src-calendar)" }}>
            <rect x="-7.5" y="-6" width="15" height="13.5" rx="2.5" />
            <path d="M-7.5 -1.5h15M-3.5 -8.5v3.5M3.5 -8.5v3.5" />
          </g>
        </g>
      )}
      {has("kimai") && (
        <g className="sync-node sync-dest" transform="translate(286 100)">
          <circle className="sync-node-bg" r="18" style={{ stroke: "var(--src-kimai)" }} />
          <g className="sync-node-icon" style={{ stroke: "var(--src-kimai)" }}>
            <circle r="8" />
            <path d="M-3.5 0.2l2.4 2.4 4.6-4.9" />
          </g>
        </g>
      )}
    </svg>
  );
}
