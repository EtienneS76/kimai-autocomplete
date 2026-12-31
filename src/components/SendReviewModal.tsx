import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatDuration, formatShortDuration, longDayLabel, minutesToTime, timeToMinutes } from "../lib/dates";
import { plural } from "../lib/plural";
import type { Referential } from "../lib/referential";
import type { BatchEntry } from "../lib/sendBatch";
import type { PlannedEntry } from "../lib/sync";
import type { DraftEntry } from "../lib/types";
import ProjectActivityPicker from "./ProjectActivityPicker";
import SourceIcon, { SOURCE_LABEL } from "./SourceIcon";

export type SendResult = { id: string; ok: boolean; message?: string };

/**
 * Récapitulatif avant envoi vers Kimai : il montre exactement ce qui sera créé (une entrée par
 * jour + projet + activité). Rien n'est envoyé tant que l'utilisateur n'a pas cliqué sur
 * « Confirmer l'envoi » : la modale n'appelle `onConfirm` qu'à ce clic. Les entrées incomplètes
 * sont listées à part et ne sont pas envoyées.
 */
export default function SendReviewModal({
  batch,
  incomplete,
  fragments,
  labelFor,
  sending,
  results,
  onConfirm,
  onClose,
  onDescriptionChange,
  onMergeFragments,
  synced,
  onRemoveRow,
  onDeleteSynced,
  commentUpdates,
  onApplyComments,
  referential,
  onAssign,
  overLimit,
  dailyLimit,
}: {
  batch: BatchEntry[];
  incomplete: PlannedEntry[];
  /** Nombre de lignes déjà fragmentées dans Kimai cette semaine (diagnostic, lecture seule). */
  fragments: number;
  labelFor: (p?: number, a?: number) => string;
  sending: boolean;
  /** Résultat du dernier envoi (affiché dans la modale). */
  results: SendResult[] | null;
  onConfirm: () => void;
  onClose: () => void;
  /** Modifie la description d'une entrée avant envoi (clé = BatchEntry.key). */
  onDescriptionChange: (key: string, description: string) => void;
  /** Regroupe les lignes fragmentées de Kimai (supprime et recrée). Absent : pas de bouton. */
  onMergeFragments?: () => Promise<void>;
  /** Entrées déjà présentes dans Kimai cette semaine (affichées pour suppression). */
  synced: { id: number; date: string; start: string; minutes: number; label: string }[];
  /** Retire une ligne du récapitulatif (elle ne sera pas envoyée). */
  onRemoveRow: (key: string) => void;
  /** Entrées Kimai sans commentaire, à compléter avec les PRs / commentaires GitHub du jour. */
  commentUpdates: { id: number; date: string; description: string }[];
  onApplyComments: () => Promise<void>;
  onDeleteSynced: (id: number) => Promise<void>;
  /** Référentiel Kimai, pour affecter un projet / activité aux lignes non rattachées. */
  referential: Referential | null;
  /** Affecte un projet / activité à une ligne non rattachée (elle rejoint alors le regroupement du jour). */
  onAssign: (entry: DraftEntry, projectId?: number, activityId?: number) => void;
  /** Jours dont le total dépasserait la cible quotidienne : l'envoi est bloqué tant qu'il y en a. */
  overLimit: { date: string; total: number }[];
  /** Cible quotidienne en minutes. */
  dailyLimit: number;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>(".modal-close")?.focus());
    return () => returnFocus.current?.focus?.();
  }, []);

  const total = batch.reduce((s, b) => s + b.durationMinutes, 0);
  const dayCount = new Set(batch.map((b) => b.date)).size;
  const days = [...new Set([...batch.map((b) => b.date), ...incomplete.map((p) => p.entry.date), ...synced.map((s) => s.date)])].sort();
  const syncedOf = (date: string) => synced.filter((s) => s.date === date).sort((a, b) => a.start.localeCompare(b.start));
  const failed = results?.filter((x) => !x.ok) ?? [];
  const okCount = (results?.length ?? 0) - failed.length;
  const entryOf = (key: string) => batch.find((b) => b.key === key);
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);
  const runDelete = async (id: number) => {
    setPendingDelete(null);
    await onDeleteSynced(id);
  };
  const [confirmMerge, setConfirmMerge] = useState(false);
  const [merging, setMerging] = useState(false);
  const runMerge = async () => {
    setMerging(true);
    try {
      await onMergeFragments?.();
    } finally {
      setMerging(false);
      setConfirmMerge(false);
    }
  };

  return createPortal(
    <div className="modal-overlay picker-overlay" onMouseDown={(e) => e.target === e.currentTarget && !sending && onClose()}>
      <div
        ref={dialog}
        className="modal send-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="send-modal-title"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !sending) {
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
        <header className="modal-head send-head">
          <div className="contrib-head-text">
            <h2 id="send-modal-title">Envoyer vers Kimai</h2>
            <span className="contrib-sub">
              {results
                ? "Résultat de l'envoi"
                : `${plural(batch.length, "entrée", "entrées")} sur ${plural(dayCount, "jour", "jours")}, ${formatDuration(total)}`}
            </span>
          </div>
          <button className="icon-button modal-close" aria-label="Fermer" title="Fermer (Échap)" onClick={onClose} disabled={sending}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>

        <div className="send-body">
          {results ? (
            <div className={`send-result ${failed.length ? "has-errors" : "all-ok"}`}>
              <p>
                {plural(okCount, "entrée créée", "entrées créées")} dans Kimai
                {failed.length ? `, ${failed.length} en échec :` : "."}
              </p>
              {failed.length > 0 && (
                <ul>
                  {failed.map((f) => {
                    const b = entryOf(f.id);
                    return (
                      <li key={f.id}>
                        <strong>
                          {b ? `${longDayLabel(b.date)} · ${labelFor(b.kimaiProjectId, b.kimaiActivityId)}` : f.id}
                        </strong>
                        <span>{f.message}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <>
              <p className="send-info">
                Une entrée par jour et par projet + activité : Kimai affichera une seule ligne par projet + activité. Ce qui
                existe déjà dans Kimai pour un même jour + projet + activité n'est pas renvoyé.
              </p>
              {fragments > 0 && (
                <div className="send-note">
                  <p>
                    Kimai contient déjà {plural(fragments, "ligne fragmentée", "lignes fragmentées")} cette semaine (plusieurs
                    entrées le même jour sur le même projet + activité).
                  </p>
                  {onMergeFragments &&
                    (confirmMerge ? (
                      <p>
                        <button type="button" className="danger" disabled={sending || merging} onClick={() => void runMerge()}>
                          {merging ? "Regroupement…" : "Confirmer : supprimer et recréer en une ligne"}
                        </button>{" "}
                        <button type="button" disabled={merging} onClick={() => setConfirmMerge(false)}>
                          Annuler
                        </button>
                      </p>
                    ) : (
                      <button type="button" disabled={sending} onClick={() => setConfirmMerge(true)}>
                        Regrouper ces lignes dans Kimai
                      </button>
                    ))}
                </div>
              )}
              {incomplete.length > 0 && (
                <p className="send-note">
                  {plural(incomplete.length, "entrée incomplète", "entrées incomplètes")} (sans projet ou activité) ne
                  {incomplete.length > 1 ? " seront" : " sera"} pas envoyée{incomplete.length > 1 ? "s" : ""}.
                </p>
              )}
              {commentUpdates.length > 0 && (
                <p className="send-note">
                  {plural(commentUpdates.length, "entrée Kimai sans commentaire", "entrées Kimai sans commentaire")} :
                  elles peuvent recevoir les PRs et commentaires GitHub du jour.{" "}
                  <button type="button" disabled={sending} onClick={() => void onApplyComments()}>
                    Ajouter les commentaires aux entrées existantes
                  </button>
                </p>
              )}
              {overLimit.length > 0 && (
                <p className="send-note send-over">
                  Dépassement de la cible de {formatDuration(dailyLimit)} par jour :{" "}
                  {overLimit.map((x) => `${longDayLabel(x.date)} (${formatDuration(x.total)})`).join(" · ")}. Retire ou
                  corrige les affectations avant d'envoyer.
                </p>
              )}
              {days.map((date) => {
                const rows = batch.filter((b) => b.date === date);
                const todo = incomplete.filter((p) => p.entry.date === date);
                return (
                  <section key={date} className="send-day">
                    <h3>
                      {longDayLabel(date)}
                      <span className="contrib-count">
                        {formatShortDuration(syncedOf(date).reduce((s, x) => s + x.minutes, 0) + rows.filter((b) => b.updateId === undefined).reduce((s, b) => s + b.durationMinutes, 0))}
                        {" / "}
                        {formatShortDuration(dailyLimit)}
                      </span>
                    </h3>
                    <ul>
                      {rows.map((b) => {
                        const dest = labelFor(b.kimaiProjectId, b.kimaiActivityId);
                        return (
                          <li key={b.key} className="send-row">
                            <span className={`send-src src-${b.sources[0]}`} title={b.sources.map((s) => SOURCE_LABEL[s]).join(", ")}>
                              <SourceIcon source={b.sources[0]} />
                            </span>
                            <span className="send-time">
                              {b.start} – {minutesToTime(timeToMinutes(b.start) + b.durationMinutes)}
                              <span className="send-dur">{formatShortDuration(b.durationMinutes)}</span>
                            </span>
                            <span className="send-text">
                              <span className="send-title" title={dest}>
                                {dest}
                              </span>
                              <span className="send-dest" title={b.labels.join("\n")}>
                                {b.labels.length > 1 ? `${b.labels.length} éléments : ` : ""}
                                {b.labels.join(" · ")}
                              </span>
                              <textarea
                                className="send-desc-input"
                                rows={2}
                                aria-label={`Description pour ${b.date} ${b.start}`}
                                placeholder="Description (facultatif)"
                                value={b.payload.description ?? ""}
                                disabled={sending}
                                onChange={(e) => onDescriptionChange(b.key, e.target.value)}
                              />
                              {b.updateId !== undefined && <span className="send-desc-label">Mise à jour d'une entrée existante</span>}
                              <button type="button" className="send-x" title="Retirer du récapitulatif" aria-label="Retirer du récapitulatif" disabled={sending} onClick={() => onRemoveRow(b.key)}>
                                ×
                              </button>
                            </span>
                          </li>
                        );
                      })}
                      {todo.map((p) => (
                        <li key={p.entry.id} className="send-row excluded">
                          <span className={`send-src src-${p.entry.source}`} title={SOURCE_LABEL[p.entry.source]}>
                            <SourceIcon source={p.entry.source} />
                          </span>
                          <span className="send-time">
                            {p.entry.start}
                            <span className="send-dur">{formatShortDuration(p.entry.durationMinutes)}</span>
                          </span>
                          <span className="send-text">
                            <span className="send-title" title={p.entry.label}>
                              {p.entry.label}
                            </span>
                            <span className="send-dest">À définir : non envoyée</span>
                          </span>
                        </li>
                      ))}
                      {syncedOf(date).map((s) => (
                        <li key={`synced-${s.id}`} className="send-row synced">
                          <span className="send-time">
                            {s.start}
                            <span className="send-dur">{formatShortDuration(s.minutes)}</span>
                          </span>
                          <span className="send-text">
                            <span className="send-title">Déjà dans Kimai : {s.label}</span>
                            {!sending &&
                              (pendingDelete === s.id ? (
                                <span className="send-x-confirm">
                                  <button type="button" className="send-x danger" title="Confirmer la suppression dans Kimai" aria-label="Confirmer la suppression dans Kimai" onClick={() => void runDelete(s.id)}>
                                    ✓
                                  </button>
                                  <button type="button" className="send-x" title="Annuler" aria-label="Annuler" onClick={() => setPendingDelete(null)}>
                                    ×
                                  </button>
                                </span>
                              ) : (
                                <button type="button" className="send-x" title="Supprimer dans Kimai" aria-label="Supprimer dans Kimai" onClick={() => setPendingDelete(s.id)}>
                                  ×
                                </button>
                              ))}
                          </span>
                        </li>
                      ))}
                      {todo.length > 0 && !sending && (
                        <li className="send-row">
                          <span className="send-text">
                            <span className="send-title">
                              Affecter les {todo.length} élément(s) non rattaché(s) à :
                            </span>
                            <ProjectActivityPicker
                              referential={referential}
                              projectId={undefined}
                              activityId={undefined}
                              chain
                              onChange={(p, a) => todo.forEach((t) => onAssign(t.entry, p, a))}
                            />
                          </span>
                        </li>
                      )}
                    </ul>
                  </section>
                );
              })}
              {batch.length === 0 && <p className="hint">Rien à envoyer pour les jours sélectionnés.</p>}
            </>
          )}
        </div>

        <footer className="send-foot">
          {results ? (
            <button className="primary" onClick={onClose}>
              Fermer
            </button>
          ) : (
            <>
              {overLimit.length > 0 && (
                <span className="send-blocked">
                  Bloqué : {overLimit.map((x) => longDayLabel(x.date)).join(", ")} dépasse{overLimit.length > 1 ? "nt" : ""} la cible. Supprime une entrée Kimai ou retire une ligne de ce jour.
                </span>
              )}
              <button onClick={onClose} disabled={sending}>
                Annuler
              </button>
              <button className="primary" onClick={onConfirm} disabled={sending || batch.length === 0 || overLimit.length > 0}>
                {sending ? "Envoi…" : `Confirmer l'envoi (${batch.length})`}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
