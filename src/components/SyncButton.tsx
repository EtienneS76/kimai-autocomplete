import { syncButtonLabels } from "../lib/syncButton";

interface Props {
  loading: boolean;
  disabled?: boolean;
  onClick: () => void;
  label?: string;
}

/** Icône « refresh » (deux flèches circulaires), qui tourne pendant la synchronisation. */
function RefreshIcon() {
  return (
    <svg className="sync-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M20.5 8.5A8.5 8.5 0 0 0 5.2 6.2L3.5 8" />
      <path d="M3.5 3.5V8H8" />
      <path d="M3.5 15.5a8.5 8.5 0 0 0 15.3 2.3l1.7-1.8" />
      <path d="M20.5 20.5V16H16" />
    </svg>
  );
}

/**
 * Bouton « Synchroniser » : même hauteur que le sélecteur de semaine, dimensions fixes quel que soit
 * l'état (les deux libellés occupent la même case, seul le visible change) ; l'icône tourne pendant la synchro.
 */
export default function SyncButton({ loading, disabled, onClick, label = "Synchroniser" }: Props) {
  const { idle, busy } = syncButtonLabels(label);
  return (
    <button
      className={`sync-button${loading ? " is-loading" : ""}`}
      disabled={disabled || loading}
      aria-busy={loading}
      aria-label={loading ? busy : idle}
      onClick={onClick}
    >
      <RefreshIcon />
      <span className="sync-label" aria-hidden>
        <span className={loading ? "off" : undefined}>{idle}</span>
        <span className={loading ? undefined : "off"}>{busy}</span>
      </span>
    </button>
  );
}
