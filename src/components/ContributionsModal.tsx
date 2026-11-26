import { openUrl } from "@tauri-apps/plugin-opener";
import { useEffect, useRef, type ReactElement } from "react";
import { createPortal } from "react-dom";
import { fromIsoDate } from "../lib/dates";
import { groupContributions, signalLinkLabel, type ContributionGroupKey } from "../lib/contributions";
import { issueUrlFromRef, type GhSignal } from "../lib/github";

const ICONS: Record<ContributionGroupKey, ReactElement> = {
  // Pull request
  pr: (
    <>
      <circle cx="6" cy="5.5" r="2" />
      <circle cx="6" cy="18.5" r="2" />
      <circle cx="18" cy="18.5" r="2" />
      <path d="M6 7.5v9M18 16.5V9a3 3 0 0 0-3-3h-4M13 3.5L10.5 6 13 8.5" />
    </>
  ),
  // Commit
  commit: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M3 12h5.5M15.5 12H21" />
    </>
  ),
  // Review (œil)
  review: (
    <>
      <path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.75" />
    </>
  ),
  // Commentaire
  comment: <path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-4.5 3.5v-3.5h-1a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z" />,
};

function GroupIcon({ group }: { group: ContributionGroupKey }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[group]}
    </svg>
  );
}

const timeOf = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** « Jeudi 26 novembre ». */
export function fullDayLabel(isoDate: string): string {
  const s = fromIsoDate(isoDate).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * « Vos contributions » : PR, commits, reviews et commentaires d'une issue pour le jour cliqué,
 * avec liens vers GitHub (ouverts dans le navigateur).
 */
export default function ContributionsModal({
  refKey,
  label,
  date,
  signals,
  onClose,
}: {
  refKey: string;
  label: string;
  /** Jour concerné (colonne du Rapport) ; absent = toute la semaine. */
  date?: string;
  signals: GhSignal[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(".modal-close")?.focus());
    return () => returnFocus.current?.focus?.();
  }, []);

  const shown = date ? signals.filter((s) => s.date === date) : signals;
  const groups = groupContributions(shown);
  const m = /^(#\d+)\s+(.*)$/.exec(label);

  return createPortal(
    <div className="modal-overlay picker-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialog}
        className="modal contrib-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contrib-modal-title"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
            return;
          }
          if (e.key !== "Tab") return;
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled])")];
          const first = items[0];
          const last = items[items.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }}
      >
        <header className="modal-head contrib-head">
          <div className="contrib-head-text">
            <h2 id="contrib-modal-title">Vos contributions</h2>
            <span className="contrib-sub">{date ? fullDayLabel(date) : "Toute la semaine"}</span>
          </div>
          <button className="icon-button modal-close" aria-label="Fermer" title="Fermer (Échap)" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>
        <div className="contrib-body">
          <div className="contrib-issue">
            <span className="contrib-issue-title" title={label}>
              {m && <span className="contrib-issue-num">{m[1]}</span>}
              {m ? m[2] : label}
            </span>
            <button
              type="button"
              className="ext-link"
              title="Ouvrir l’issue sur GitHub"
              aria-label="Ouvrir l’issue sur GitHub"
              onClick={() => void openUrl(issueUrlFromRef(refKey))}
            >
              ↗
            </button>
          </div>
          {groups.length === 0 && <p className="hint">Aucune contribution ce jour-là.</p>}
          {groups.map((g) => (
            <section key={g.key} className={`contrib-group g-${g.key}`}>
              <h3>
                <span className="contrib-group-icon">
                  <GroupIcon group={g.key} />
                </span>
                {g.title}
                <span className="contrib-count">{g.items.length}</span>
              </h3>
              <ul>
                {g.items.map((s, i) => {
                  const text = s.detail ?? (s.url ? signalLinkLabel(s.url) : s.label);
                  const content = (
                    <>
                      <span className="contrib-text" title={text}>
                        {text}
                      </span>
                      <span className="contrib-meta">
                        {s.short && <span className="contrib-short">{s.short}</span>}
                        {s.state && <span className={`contrib-state st-${s.kind}`}>{s.state}</span>}
                        {s.at && <span className="contrib-time">{timeOf(s.at)}</span>}
                      </span>
                      <span className="contrib-ext" aria-hidden>
                        {s.url ? "↗" : ""}
                      </span>
                    </>
                  );
                  return (
                    <li key={i}>
                      {s.url ? (
                        <button
                          type="button"
                          className="contrib-item"
                          title={`Ouvrir sur GitHub : ${signalLinkLabel(s.url)}`}
                          onClick={() => void openUrl(s.url!)}
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="contrib-item static">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
