import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PageHeader from "./PageHeader";
import { fromIsoDate, isoWeekday, toIsoDate, weekDates } from "../lib/dates";
import { flashElements } from "../lib/flash";
import { agendaKey, loadCached, peekCached, syncedLabel } from "../lib/weekCache";
import LoadingOverlay from "./LoadingOverlay";
import SyncBar from "./SyncBar";
import type { CalendarEvent } from "../lib/calendar";
import {
  effectiveDuration,
  findRule,
  overrideFor,
  ruleMatches,
  withIgnoreRule,
  type CalendarAssignment,
  type CalendarOverrides,
  type CalendarRule,
} from "../lib/calendarRules";
import AssignMeeting from "./AssignMeeting";
import ChevronIcon from "./ChevronIcon";
import { plural } from "../lib/plural";
import DurationField from "./DurationField";
import { loadCalendarWeek } from "../lib/calendarSource";
import { activityLabel, projectLabel, type Referential } from "../lib/referential";
import type { Settings } from "../lib/types";
import MeetingColumns, { type MeetingRow } from "./MeetingColumns";
import MenuButton from "./MenuButton";
import ProjectActivityPicker from "./ProjectActivityPicker";

interface Props {
  settings: Settings;
  /** Jours marqués absents (dates YYYY-MM-DD) : leurs réunions sont ignorées. */
  absences?: string[];
  referential: Referential | null;
  rules: CalendarRule[];
  /** Réunions ignorées au cas par cas (ids uid@début). */
  ignoredEvents: string[];
  /** Réunions affectées une par une (sans règle). */
  calendarOverrides: CalendarOverrides;
  onCalendarOverrides: (o: CalendarOverrides) => void;
  /** Semaine affichée (partagée entre les onglets). */
  monday: Date;
  onMonday: (monday: Date) => void;
  onOpenSettings: () => void;
  onRules: (rules: CalendarRule[]) => void;
  onIgnoredEvents: (ids: string[]) => void;
  /** Réunion à montrer (navigation depuis le Planning) ; n change à chaque demande. */
  focus?: { date: string; eventId: string; n: number } | null;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function AgendaView({
  settings,
  referential,
  rules,
  ignoredEvents,
  calendarOverrides,
  onCalendarOverrides,
  monday,
  onMonday,
  onOpenSettings,
  onRules,
  onIgnoredEvents,
  focus,
  absences = [],
}: Props) {
  const configured = !!settings.calendarIcsUrl.trim();
  const key = agendaKey(toIsoDate(monday), settings);
  const [allEvents, setEvents] = useState<CalendarEvent[] | null>(() => peekCached<CalendarEvent[]>(key)?.data ?? null);
  // Un jour absent ignore ses réunions (comme dans le Planning).
  const events = useMemo(() => allEvents?.filter((ev) => !absences.includes(ev.date)) ?? null, [allEvents, absences]);
  const [syncedAt, setSyncedAt] = useState<Date | null>(() => peekCached(key)?.syncedAt ?? null);
  const [loading, setLoading] = useState(false);
  // Déconnexion : plus aucune réunion affichée (et aucune requête).
  useEffect(() => {
    if (!configured) {
      setEvents(null);
      setSyncedAt(null);
    }
  }, [configured]);
  const [error, setError] = useState<string | null>(null);
  // Semaine affichée : une réponse qui arrive pour une autre semaine est ignorée.
  const currentKey = useRef(key);
  currentKey.current = key;

  const sync = useCallback(
    async (force: boolean) => {
      if (!configured) return;
      const requested = key;
      setLoading(true);
      setError(null);
      try {
        const r = await loadCached(key, () => loadCalendarWeek(settings, monday), force);
        if (currentKey.current !== requested) return;
        setEvents(r.data);
        setSyncedAt(r.syncedAt);
      } catch (e) {
        // Les réunions déjà affichées pour CETTE semaine sont conservées.
        if (currentKey.current === requested) setError(errorText(e));
      } finally {
        if (currentKey.current === requested) setLoading(false);
      }
    },
    [configured, key, settings, monday],
  );

  // Semaine en cache : affichée tout de suite ; sinon chargée une fois.
  useEffect(() => {
    const hit = peekCached<CalendarEvent[]>(key);
    setEvents(hit?.data ?? null);
    setSyncedAt(hit?.syncedAt ?? null);
    setError(null);
    setLoading(false);
    if (!hit) void sync(false);
  }, [key, sync]);

  const updateRule = (id: string, patch: Partial<CalendarRule>) =>
    onRules(rules.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  /** Nouvelle règle en haut de la liste (donc prioritaire), avec le curseur dans son texte. */
  const addRule = (match = "") => {
    const id = crypto.randomUUID();
    onRules([{ id, match, isRegex: false, action: "map" }, ...rules]);
    editRule(id);
  };
  const moveRule = (index: number, delta: number) => {
    const next = [...rules];
    const [r] = next.splice(index, 1);
    next.splice(index + delta, 0, r);
    onRules(next);
  };

  const idsOf = (ev: CalendarEvent) => ev.sourceIds ?? [ev.id];
  const isIgnoredOnce = (ev: CalendarEvent) => idsOf(ev).some((id) => ignoredEvents.includes(id));
  const ignoreOnce = (ev: CalendarEvent) =>
    onIgnoredEvents([...ignoredEvents, ...idsOf(ev).filter((id) => !ignoredEvents.includes(id))]);
  const restoreOnce = (ev: CalendarEvent) =>
    onIgnoredEvents(ignoredEvents.filter((id) => !idsOf(ev).includes(id)));
  const ignoreAlways = (ev: CalendarEvent) =>
    onRules(withIgnoreRule(rules, ev.title, crypto.randomUUID()));

  /** Met une règle en évidence dans la table et place le curseur dans son texte. */
  const [highlightRule, setHighlightRule] = useState<string | null>(null);
  const editRule = (id: string, focus: "text" | "project" = "text") => {
    setHighlightRule(id);
    setPageTab("rules");
    // Après le rendu de l'onglet Règles : on fait défiler jusqu'à la règle et on place le curseur.
    setTimeout(() => {
      const card = document.getElementById(`rule-${id}`);
      card?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (focus === "project") card?.querySelector<HTMLElement>(".combo-trigger")?.focus();
      else document.getElementById(`rule-input-${id}`)?.focus();
    }, 60);
    setTimeout(() => setHighlightRule((h) => (h === id ? null : h)), 2500);
  };

  /** Afficher aussi, grisées, les réunions ignorées (dans les mêmes colonnes). */
  const [showIgnored, setShowIgnored] = useState(false);
  const weekDays = weekDates(monday)
    .map(toIsoDate)
    .filter((d) => settings.workDays.includes(isoWeekday(fromIsoDate(d))));
  const rows: MeetingRow[] = (events ?? []).map((ev) => {
    // Priorité : affectation de cette réunion > règle (comme dans le calcul de la semaine).
    const assigned = overrideFor(ev, calendarOverrides);
    const rule = assigned ? undefined : findRule(rules, ev.title);
    const ignoredOnce = isIgnoredOnce(ev);
    return {
      ev,
      rule,
      assigned,
      ignoredOnce,
      ignored: ignoredOnce || rule?.action === "ignore",
      minutes: assigned?.durationMinutes && assigned.durationMinutes > 0 ? assigned.durationMinutes : effectiveDuration(ev, rule),
    };
  });

  // ——— Affectation d'une réunion précise (popover sur « À définir ») ———
  const [assigning, setAssigning] = useState<{ ev: CalendarEvent; anchor: HTMLElement } | null>(null);
  const assignmentKey = (ev: CalendarEvent) =>
    (ev.sourceIds ?? [ev.id]).find((id) => calendarOverrides[id]) ?? ev.id;
  const assign = (ev: CalendarEvent, a: CalendarAssignment) =>
    onCalendarOverrides({ ...calendarOverrides, [assignmentKey(ev)]: a });
  const unassign = (ev: CalendarEvent) => {
    const next = { ...calendarOverrides };
    for (const id of ev.sourceIds ?? [ev.id]) delete next[id];
    onCalendarOverrides(next);
  };
  const createRuleFrom = (ev: CalendarEvent, a: CalendarAssignment) => {
    const id = crypto.randomUUID();
    // En tête de liste : la nouvelle règle passe avant les autres.
    onRules([{ id, match: ev.title, isRegex: false, action: "map", ...a }, ...rules]);
    unassign(ev);
    editRule(id);
  };
  const assignedTooltip = (a: CalendarAssignment) =>
    [
      "Affectée à cette réunion seulement",
      `Projet : ${referential ? projectLabel(referential, a.kimaiProjectId) : "—"}`,
      `Activité : ${referential ? activityLabel(referential, a.kimaiActivityId) : "—"}`,
      a.durationMinutes ? `Durée : ${a.durationMinutes} min` : null,
      "Cliquer pour modifier",
    ]
      .filter(Boolean)
      .join("\n");
  const toImport = rows.filter((r) => !r.ignored);
  /** Réunions sans affectation ni règle complète (projet + activité). */
  const unsortedCount = toImport.filter(
    (r) =>
      !r.assigned &&
      (!r.rule || r.rule.kimaiProjectId === undefined || r.rule.kimaiActivityId === undefined),
  ).length;
  /** Onglets de la page : réunions de la semaine (par défaut) ou règles de tri. */
  const [pageTab, setPageTab] = useState<"meetings" | "rules">("meetings");
  // Arrivée depuis le Planning : onglet Réunions, réunion amenée dans la vue et surlignée.
  useEffect(() => {
    if (!focus) return;
    setPageTab("meetings");
    flashElements(`[data-meeting="${CSS.escape(focus.eventId)}"]`, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  const ignoredRows = rows.filter((r) => r.ignored);

  const ruleDestination = (r: CalendarRule) => {
    const label = ruleLabel(r);
    return r.kimaiProjectId === undefined || r.kimaiActivityId === undefined ? (
      <>
        <button className="define-button" title="La règle n'a pas encore de projet / activité : la compléter" onClick={() => editRule(r.id, "project")}>
          <DefineIcon />
          À définir
          <ChevronIcon size={12} className="chevron" />
        </button>
      </>
    ) : (
      <button
        className="pill pill-button"
        title={ruleTooltip(r)}
        onClick={() => editRule(r.id)}
      >
        {label}
      </button>
    );
  };

  /** Infobulle complète : projet, activité, durée et règle d'origine. */
  const ruleTooltip = (r: CalendarRule) =>
    [
      `Projet : ${referential ? projectLabel(referential, r.kimaiProjectId) : "—"}`,
      `Activité : ${referential ? activityLabel(referential, r.kimaiActivityId) : "—"}`,
      r.durationMinutes ? `Durée imposée : ${r.durationMinutes} min` : null,
      `Règle : le titre ${r.isRegex ? "correspond à" : "contient"} « ${r.match} »`,
      "Cliquer pour ouvrir la règle",
    ]
      .filter(Boolean)
      .join("\n");

  const ruleLabel = (r: CalendarRule | undefined) => {
    if (!r) return null;
    if (r.action === "ignore") return "Ignorée";
    if (!referential || r.kimaiProjectId === undefined) return "Règle sans projet";
    return [projectLabel(referential, r.kimaiProjectId), activityLabel(referential, r.kimaiActivityId)]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <section className="settings agenda-page">
      <PageHeader
        title="Agenda"
        service="agenda"
        synced={syncedAt && !loading ? syncedLabel(syncedAt) : undefined}
      />
      <SyncBar
        monday={monday}
        onMonday={onMonday}
        loading={loading}
        disabled={!configured}
        onSync={() => void sync(true)}
      />
      {!configured && (
        <p className="warning">
          Aucun agenda configuré.{" "}
          <button className="link" onClick={onOpenSettings}>
            Configurer dans Réglages
          </button>
        </p>
      )}
      {error && <p className="error">{error}</p>}

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={pageTab === "meetings"} className={pageTab === "meetings" ? "on" : ""} onClick={() => setPageTab("meetings")}>
          Réunions de la semaine
        </button>
        <button role="tab" aria-selected={pageTab === "rules"} className={pageTab === "rules" ? "on" : ""} onClick={() => setPageTab("rules")}>
          Règles de tri
        </button>
      </div>

      {pageTab === "meetings" && (
      <LoadingOverlay loading={loading} empty={!events} sources={["agenda"]}>
      {events && (
        <div className="panel">
          <div className="view-filter tab-toolbar">
            <span className="hint">
              {plural(toImport.length, "réunion à importer", "réunions à importer")}
              {unsortedCount > 0 && ` · ${unsortedCount} à définir`}
              {ignoredRows.length > 0 && ` · ${plural(ignoredRows.length, "ignorée", "ignorées")}`}
            </span>
            <label className="checkbox-inline">
              <input type="checkbox" checked={showIgnored} onChange={(e) => setShowIgnored(e.target.checked)} />
              Voir les réunions ignorées ({ignoredRows.length})
            </label>
          </div>
          <MeetingColumns
            days={weekDays}
            rows={showIgnored ? rows : toImport}
            empty="Aucune réunion à importer cette semaine."
          >
            {(row) =>
              !row.ignored ? (
                <>
                  <div className="meeting-foot">
                  <div className="meeting-dest">
                    {row.assigned ? (
                      <button
                        className="pill pill-button assigned"
                        title={assignedTooltip(row.assigned)}
                        onClick={(e) => setAssigning({ ev: row.ev, anchor: e.currentTarget })}
                      >
                        {ruleLabel({ id: "", match: "", isRegex: false, action: "map", ...row.assigned })}
                      </button>
                    ) : row.rule ? (
                      ruleDestination(row.rule)
                    ) : (
                      <button
                        className="define-button"
                        title="Choisir le projet et l'activité de cette réunion"
                        aria-haspopup="dialog"
                        onClick={(e) => setAssigning({ ev: row.ev, anchor: e.currentTarget })}
                      >
                        <DefineIcon />
                        À définir
                        <ChevronIcon size={12} className="chevron" />
                      </button>
                    )}
                  </div>
                  <div className="meeting-actions">
                    <MenuButton
                      items={[
                        ...(row.assigned
                          ? [
                              {
                                label: "Modifier l'affectation",
                                onSelect: () => {
                                  const el = document.querySelector<HTMLElement>(`[data-meeting="${CSS.escape(row.ev.id)}"] .pill-button`);
                                  if (el) setAssigning({ ev: row.ev, anchor: el });
                                },
                              },
                              { label: "Retirer l'affectation", onSelect: () => unassign(row.ev) },
                            ]
                          : []),
                        {
                          label: "Créer une règle de tri",
                          title: `Nouvelle règle « Ranger dans » pour les réunions intitulées « ${row.ev.title} »`,
                          onSelect: () => {
                            const id = crypto.randomUUID();
                            onRules([{ id, match: row.ev.title, isRegex: false, action: "map" }, ...rules]);
                            editRule(id, "project");
                          },
                        },
                        ...(row.rule ? [{ label: "Modifier la règle", onSelect: () => editRule(row.rule!.id) }] : []),
                        { label: "Ignorer cette fois", onSelect: () => ignoreOnce(row.ev) },
                        {
                          label: "Toujours ignorer",
                          title: `Crée une règle « Ignorer » sur « ${row.ev.title} »`,
                          onSelect: () => ignoreAlways(row.ev),
                        },
                      ]}
                    />
                  </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="meeting-foot">
                  <div className="meeting-dest">
                    {row.ignoredOnce ? (
                      <span className="badge muted">Ignorée cette fois</span>
                    ) : (
                      <button
                        className="badge muted pill-button"
                        title={`Règle : ignorer si le titre ${row.rule?.isRegex ? "correspond à" : "contient"} « ${row.rule?.match} »\nCliquer pour ouvrir la règle`}
                        onClick={() => row.rule && editRule(row.rule.id)}
                      >
                        Règle « {row.rule?.match} »
                      </button>
                    )}
                  </div>
                  <div className="meeting-actions">
                    {row.ignoredOnce ? (
                      <MenuButton
                        title="Actions"
                        items={[{ label: "Ne plus ignorer", onSelect: () => restoreOnce(row.ev) }]}
                      />
                    ) : (
                      <MenuButton
                        title="Actions"
                        items={[
                          {
                            label: "Ne plus ignorer (supprime la règle)",
                            title: "Rétablit toutes les réunions visées par cette règle",
                            onSelect: () => onRules(rules.filter((r) => r.id !== row.rule!.id)),
                          },
                          { label: "Modifier la règle", onSelect: () => editRule(row.rule!.id) },
                        ]}
                      />
                    )}
                  </div>
                  </div>
                </>
              )
            }
          </MeetingColumns>
        </div>
      )}
      </LoadingOverlay>
      )}

      {pageTab === "rules" && (
      <div className="panel">
        <div className="panel-head tab-toolbar">
          <p className="hint">
            La règle du haut s'applique en premier : chaque réunion prend la première règle qui correspond
            à son titre (rangée dans un projet Kimai, ou ignorée).
          </p>
          <button className="primary" onClick={() => addRule()}>
            + Ajouter une règle
          </button>
        </div>
        <div className="tab-body">
        <div className="rule-list">
          {rules.length === 0 && (
            <p className="hint">Aucune règle : ajoute-en une, ou utilise « Créer une règle » sur une réunion.</p>
          )}
          {rules.map((r, i) => {
            const matched = (events ?? []).filter((ev) => ruleMatches(r, ev.title));
            return (
              <div key={r.id} id={`rule-${r.id}`} className={`rule-card${highlightRule === r.id ? " highlight" : ""}`}>
                <div className="rule-line">
                  <span className="rule-word">Si le titre</span>
                  <select
                    className="rule-type"
                    value={r.isRegex ? "regex" : "contains"}
                    onChange={(e) => updateRule(r.id, { isRegex: e.target.value === "regex" })}
                  >
                    <option value="contains">contient</option>
                    <option value="regex">correspond à l'expression</option>
                  </select>
                  <input
                    id={`rule-input-${r.id}`}
                    className="rule-match"
                    value={r.match}
                    placeholder={r.isRegex ? "daily|stand-up" : "ex. Refinement"}
                    onChange={(e) => updateRule(r.id, { match: e.target.value })}
                  />
                  <span className="rule-word">→</span>
                  <div className="segmented small" role="radiogroup" aria-label="Action">
                    {(["map", "ignore"] as const).map((a) => (
                      <button
                        key={a}
                        role="radio"
                        aria-checked={r.action === a}
                        className={r.action === a ? "on" : undefined}
                        onClick={() => updateRule(r.id, { action: a })}
                      >
                        {a === "map" ? "Ranger dans" : "Ignorer"}
                      </button>
                    ))}
                  </div>
                  <span className="rule-spacer" />
                  <MenuButton
                    title="Actions sur la règle"
                    items={[
                      ...(i > 0 ? [{ label: "Monter", onSelect: () => moveRule(i, -1) }] : []),
                      ...(i < rules.length - 1 ? [{ label: "Descendre", onSelect: () => moveRule(i, 1) }] : []),
                      { label: "Supprimer", danger: true, onSelect: () => onRules(rules.filter((x) => x.id !== r.id)) },
                    ]}
                  />
                </div>
                {r.action === "map" && (
                  <div className="rule-line rule-sub">
                    <ProjectActivityPicker
                      referential={referential}
                      projectId={r.kimaiProjectId}
                      activityId={r.kimaiActivityId}
                      onChange={(kimaiProjectId, kimaiActivityId) => updateRule(r.id, { kimaiProjectId, kimaiActivityId })}
                    />
                    <DurationField
                      value={r.durationMinutes}
                      meetingMinutes={mostCommonDuration(matched)}
                      onChange={(durationMinutes) => updateRule(r.id, { durationMinutes })}
                    />
                  </div>
                )}
                {events && (
                  <div className="rule-matches hint">
                    {matched.length === 0
                      ? "Aucune réunion concernée cette semaine"
                      : `${plural(matched.length, "réunion concernée", "réunions concernées")} cette semaine`}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <p className="hint">
          « contient » : le titre doit contenir ce texte, majuscules ignorées. « correspond à l'expression » :
          pour plusieurs variantes, ex. daily|stand-up.
        </p>
        </div>
      </div>
      )}


      {assigning && (
        <AssignMeeting
          anchor={assigning.anchor}
          event={assigning.ev}
          current={overrideFor(assigning.ev, calendarOverrides)}
          referential={referential}
          onClose={() => setAssigning(null)}
          onAssign={(a) => assign(assigning.ev, a)}
          onCreateRule={(a) => createRuleFrom(assigning.ev, a)}
        />
      )}
    </section>
  );
}

/** Durée la plus fréquente parmi les réunions visées par une règle. */
function mostCommonDuration(events: CalendarEvent[]): number | undefined {
  const counts = new Map<number, number>();
  for (const e of events) counts.set(e.durationMinutes, (counts.get(e.durationMinutes) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
}

/** Petite icône « + » des boutons « À définir ». */
function DefineIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <path d="M8 3.5v9M3.5 8h9" />
    </svg>
  );
}
