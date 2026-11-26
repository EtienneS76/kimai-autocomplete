import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { highlightRanges } from "../lib/referential";
import { SearchIcon } from "./ToggleIcons";
import { createPortal } from "react-dom";

export interface ComboItem {
  value: number;
  /** Libellé principal (texte normal). */
  label: string;
  /** Suite du libellé, en gris plus petit en dessous (ex. ce qui suit « : »). */
  secondary?: string;
  /** Petite étiquette grise alignée à droite (ex. le client). */
  tag?: string;
  /** Texte complet affiché au survol. */
  tooltip?: string;
}

export interface ComboSection {
  key: string;
  title?: string;
  /** Nombre affiché dans l'en-tête de section (« FY27 · 35 »). */
  count?: number;
  /** Trait de séparation fin avant la section. */
  separator?: boolean;
  /** Bouton dans l'en-tête de section (ex. punaise). */
  action?: ReactNode;
  items: ComboItem[];
}

interface Props {
  value?: number;
  /** Libellé de la valeur choisie, affiché sur le bouton. */
  valueLabel?: string;
  placeholder: string;
  searchPlaceholder: string;
  disabled?: boolean;
  /** Sections à afficher pour une recherche donnée. */
  sections: (query: string) => ComboSection[];
  /** Filtres entre la recherche et la liste. */
  filters?: ReactNode;
  /** Élément en fin de ligne (ex. étoile des favoris). */
  trailing?: (item: ComboItem) => ReactNode;
  emptyMessage?: string;
  /** Lien de l'état vide (ex. « Effacer les filtres »). */
  emptyAction?: { label: string; onClick: () => void };
  onChange: (value: number | undefined) => void;
  /** Précision ajoutée à l'infobulle du déclencheur (ex. « Valeur par défaut (Préférences) »). */
  hint?: string;
  /** Changer cette valeur (> 0) ouvre la modale (ouverture pilotée de l'extérieur). */
  openKey?: number;
  /** Titre de la modale de choix (ex. « Choisir un projet »). */
  modalTitle?: string;
  /** Modale large (projets) ou compacte (activités). */
  modalSize?: "wide" | "compact";
}

/** Texte avec les passages correspondant à la recherche surlignés (casse et accents ignorés). */
function Highlight({ text, query }: { text: string; query: string }) {
  const ranges = highlightRanges(text, query);
  if (!ranges.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s > at) parts.push(text.slice(at, s));
    parts.push(<mark key={i}>{text.slice(s, e)}</mark>);
    at = e;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** Liste déroulante avec recherche : flèches pour naviguer, Entrée pour choisir, Échap pour fermer. */
export default function Combobox({
  value,
  valueLabel,
  placeholder,
  searchPlaceholder,
  disabled,
  sections,
  filters,
  trailing,
  emptyMessage = "Aucun résultat",
  emptyAction,
  onChange,
  modalTitle = "Choisir",
  modalSize = "wide",
  hint,
  openKey,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (openKey && !disabled) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);

  const shown = useMemo(() => (open ? sections(query) : []), [open, query, sections]);
  /** Options navigables dans l'ordre d'affichage. */
  const flat = useMemo(() => shown.flatMap((s) => s.items.map((it) => it.value)), [shown]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
  }, []);

  useEffect(() => {
    if (!open) return;
    const i = flat.findIndex((v) => v !== undefined && v === value);
    setActive(i >= 0 ? i : 0);
    requestAnimationFrame(() => input.current?.focus());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  /** Recliquer sur l'option déjà choisie la retire (valeur vide). */
  const choose = (v: number | undefined) => {
    onChange(v !== undefined && v === value ? undefined : v);
    close();
    button.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active < flat.length) choose(flat[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
      button.current?.focus();
    }
  };

  let index = 0;
  const optionProps = (v: number | undefined) => {
    const i = index++;
    const selected = v !== undefined && v === value;
    return {
      "data-index": i,
      role: "option",
      "aria-selected": selected,
      className: `combo-option${i === active ? " active" : ""}${selected ? " selected" : ""}`,
      onMouseMove: () => i !== active && setActive(i),
      onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
      onClick: () => choose(v),
    };
  };
  const total = shown.reduce((n, s) => n + s.items.length, 0);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="combo-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={[valueLabel || placeholder, hint].filter(Boolean).join("\n")}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className={valueLabel ? undefined : "placeholder"}>{valueLabel || placeholder}</span>
        <SearchIcon size={14} className="search-icon" />
      </button>
      {open &&
        createPortal(
          <div
            className="modal-overlay picker-overlay"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                close();
                button.current?.focus();
              }
            }}
          >
            <div
              className={`modal picker-modal ${modalSize}`}
              role="dialog"
              aria-modal="true"
              aria-label={modalTitle}
              onKeyDown={(e) => {
                // Piège le focus dans la modale (Tab / Maj+Tab).
                if (e.key !== "Tab") return;
                const items = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), input")];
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
              <header className="modal-head">
                <h2>{modalTitle}</h2>
                <button
                  type="button"
                  className="icon-button modal-close"
                  aria-label="Fermer"
                  title="Fermer (Échap)"
                  onClick={() => {
                    close();
                    button.current?.focus();
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </header>
        <div className="combo-search-wrap">
          <span className="combo-search-icon" aria-hidden>
            ⌕
          </span>
          <input
            ref={input}
            className="combo-search"
            placeholder={searchPlaceholder}
            value={query}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        {filters && <div className="combo-filters">{filters}</div>}
        <div ref={listRef} id={listId} className="combo-list" role="listbox">
          {shown.map((s) =>
            s.items.length === 0 ? null : (
              <div key={s.key} role="group" aria-label={s.title}>
                {s.separator && <hr className="combo-separator" />}
                {s.title && (
                  <div className="combo-group">
                    <span>
                      {s.title}
                      {s.count !== undefined && <span className="combo-group-count">{s.count}</span>}
                    </span>
                    {s.action}
                  </div>
                )}
                {s.items.map((it) => {
                  const props = optionProps(it.value);
                  return (
                    <div
                      key={it.value}
                      {...props}
                      title={props["aria-selected"] ? "Cliquer pour retirer" : (it.tooltip ?? it.label)}
                    >
                      <span className="combo-check" aria-hidden>
                        {props["aria-selected"] && (
                          <>
                            <span className="check-on">✓</span>
                            <span className="check-off">✕</span>
                          </>
                        )}
                      </span>
                      <span className="combo-text">
                        <span className="combo-label">
                          <Highlight text={it.label} query={query} />
                        </span>
                        {it.secondary && (
                          <span className="combo-secondary">
                            <Highlight text={it.secondary} query={query} />
                          </span>
                        )}
                      </span>
                      {it.tag && <span className="combo-tag">{it.tag}</span>}
                      {trailing?.(it)}
                    </div>
                  );
                })}
              </div>
            ),
          )}
          {total === 0 && (
            <div className="combo-empty">
              {emptyMessage}
              {emptyAction && (
                <button type="button" className="link" onMouseDown={(e) => e.preventDefault()} onClick={emptyAction.onClick}>
                  {emptyAction.label}
                </button>
              )}
            </div>
          )}
        </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
