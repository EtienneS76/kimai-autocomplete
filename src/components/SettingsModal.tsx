import { getVersion } from "@tauri-apps/api/app";
import { formatVersion } from "../lib/updates";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import NavIcon, { type NavIconName } from "./NavIcon";

const ISSUES_URL = "https://github.com/EtienneS76/kimai-autocomplete";
import type { Connections, Service } from "./useConnections";

/** Catégories de la modale Paramètres (= id de la carte affichée à droite). */
export type SettingsCategory =
  | "prefs-week"
  | "prefs-absences"
  | "prefs-default-project"
  | "settings-appearance"
  | "settings-kimai"
  | "settings-agenda"
  | "settings-github";

interface Item {
  id: SettingsCategory;
  label: string;
  icon: NavIconName;
  service?: Service;
}

export const SETTINGS_GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Préférences",
    items: [
      { id: "prefs-week", label: "Semaine de travail", icon: "clock" },
      { id: "prefs-absences", label: "Absences", icon: "absence" },
      { id: "prefs-default-project", label: "Projet par défaut", icon: "target" },
    ],
  },
  {
    title: "Connexions",
    items: [
      { id: "settings-appearance", label: "Apparence", icon: "monitor" },
      { id: "settings-kimai", label: "Kimai", icon: "planning", service: "kimai" },
      { id: "settings-agenda", label: "Google Agenda", icon: "agenda", service: "agenda" },
      { id: "settings-github", label: "GitHub", icon: "github", service: "github" },
    ],
  },
];
const ALL_ITEMS = SETTINGS_GROUPS.flatMap((g) => g.items);

interface Props {
  open: boolean;
  category: SettingsCategory;
  onCategory: (c: SettingsCategory) => void;
  onClose: () => void;
  connections: Connections;
  /** Relance le guide de démarrage. */
  onTour?: () => void;
  /** Contenu de la catégorie sélectionnée. */
  children: ReactNode;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modale « Paramètres » centrée : catégories à gauche, une catégorie à la fois à droite
 * (défilement interne). Échap / ✕ / clic sur le fond pour fermer, focus piégé, retour du focus.
 */
export default function SettingsModal({ open, category, onCategory, onClose, connections, onTour, children }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    void getVersion().then(setVersion).catch(() => setVersion(null));
  }, []);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    returnFocus.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() =>
      dialog.current?.querySelector<HTMLElement>(`[data-category="${category}"]`)?.focus(),
    );
    return () => returnFocus.current?.focus?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      // Un panneau flottant ou la modale de choix de projet se ferme d'abord elle-même.
      if (e.defaultPrevented || document.querySelector(".popover, .picker-overlay")) return;
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "Tab" && dialog.current) {
      const items = [...dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onNavKey = (e: React.KeyboardEvent) => {
    const i = ALL_ITEMS.findIndex((x) => x.id === category);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = ALL_ITEMS[(i + (e.key === "ArrowDown" ? 1 : -1) + ALL_ITEMS.length) % ALL_ITEMS.length];
      onCategory(next.id);
      requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(`[data-category="${next.id}"]`)?.focus());
    }
  };

  const current = ALL_ITEMS.find((x) => x.id === category);

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialog}
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        onKeyDown={onKeyDown}
      >
        <header className="modal-head">
          <h2 id="settings-modal-title">Paramètres</h2>
          <button className="icon-button modal-close" aria-label="Fermer" title="Fermer (Échap)" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>
        <div className="modal-body">
          <nav className="settings-nav" aria-label="Catégories" onKeyDown={onNavKey}>
            {SETTINGS_GROUPS.map((g) => (
              <div key={g.title} className="settings-nav-group">
                <div className="settings-nav-title">{g.title}</div>
                {g.items.map((item) => (
                  <button
                    key={item.id}
                    data-category={item.id}
                    className={`settings-nav-item${item.id === category ? " active" : ""}`}
                    aria-current={item.id === category ? "page" : undefined}
                    tabIndex={item.id === category ? 0 : -1}
                    onClick={() => onCategory(item.id)}
                  >
                    <NavIcon name={item.icon} />
                    <span className="settings-nav-label">{item.label}</span>
                    {item.service && (
                      <span
                        className={`dot ${connections[item.service].state}`}
                        title={connections[item.service].message}
                        aria-hidden
                      />
                    )}
                  </button>
                ))}
              </div>
            ))}
            <div className="settings-nav-foot">
              {onTour && (
                <button type="button" className="settings-nav-item" onClick={onTour} title="Relancer le guide de connexion Kimai, GitHub et Agenda">
                  <NavIcon name="preferences" />
                  <span className="settings-nav-label">Guide de démarrage</span>
                </button>
              )}
              <button
                type="button"
                className="settings-nav-item"
                title="Ouvre le dépôt GitHub dans ton navigateur"
                aria-label="Signaler un problème"
                onClick={() => void openUrl(ISSUES_URL)}
              >
                <NavIcon name="bug" />
                <span className="settings-nav-label">Un problème ?</span>
              </button>
              {version && <div className="app-version">Version {formatVersion(version).slice(1)}</div>}
            </div>
          </nav>
          <div className="settings-pane" aria-label={current?.label}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
