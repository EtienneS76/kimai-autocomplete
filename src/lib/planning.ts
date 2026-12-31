import type { PlannedEntry } from "./sync";
import type { DraftEntry, Source } from "./types";

/** Clé stable d'un complément, commune à tous ses fragments horaires. */
export const fillAssignmentId = (id: string) =>
  id.startsWith("manual-fill:") || id.startsWith("pattern:")
    ? id.replace(/:\d+$/, "")
    : id;

/** Affectation choisie directement dans le Planning pour une entrée (clé = id du brouillon). */
export interface EntryAssignment {
  kimaiProjectId?: number;
  kimaiActivityId?: number;
}
export type EntryOverrides = Record<string, EntryAssignment>;

/** Applique les affectations faites dans le Planning (elles priment sur la source). */
export function applyEntryOverrides(drafts: DraftEntry[], overrides: EntryOverrides): DraftEntry[] {
  if (!Object.keys(overrides).length) return drafts;
  return drafts.map((d) => {
    const o = overrides[fillAssignmentId(d.id)];
    return o && o.kimaiProjectId !== undefined ? { ...d, kimaiProjectId: o.kimaiProjectId, kimaiActivityId: o.kimaiActivityId } : d;
  });
}

/**
 * Où ranger un choix de projet / activité fait depuis le Planning, selon l'origine de l'entrée :
 * - réunion d'agenda → affectation de cette occurrence (comme dans l'onglet Agenda) ;
 * - temps GitHub d'un projet GitHub → correspondance de ce projet (vaut pour toutes ses issues) ;
 * - temps GitHub d'une issue reliée → affectation de l'issue ;
 * - le reste (pattern, absence, GitHub « à définir ») → affectation de cette entrée seulement.
 */
export type AssignmentTarget =
  | { kind: "calendar"; eventId: string }
  | { kind: "github-project"; project: string }
  | { kind: "issue"; ref: string }
  | { kind: "entry"; id: string };

export function assignmentTarget(draft: Pick<DraftEntry, "id" | "date" | "source">): AssignmentTarget {
  if (draft.source === "calendar" && draft.id.startsWith("calendar:")) {
    return { kind: "calendar", eventId: draft.id.slice("calendar:".length) };
  }
  if (draft.source === "github") {
    const prefix = `github:${draft.date}:`;
    if (draft.id.startsWith(prefix)) {
      const key = draft.id.slice(prefix.length).replace(/:\d+$/, "");
      if (key.startsWith("issue:")) return { kind: "issue", ref: key.slice("issue:".length) };
      if (key !== "a-definir" && key !== "defaut") return { kind: "github-project", project: key };
    }
  }
  return { kind: "entry", id: fillAssignmentId(draft.id) };
}

export type Missing = "project" | "activity";

/** Ce qu'il manque à une entrée pour être envoyée à Kimai. */
export function missingFields(e: Pick<DraftEntry, "kimaiProjectId" | "kimaiActivityId">): Missing[] {
  const out: Missing[] = [];
  if (e.kimaiProjectId === undefined) out.push("project");
  if (e.kimaiActivityId === undefined) out.push("activity");
  return out;
}

/**
 * Enchaînement des modales : après le choix d'un projet, faut-il ouvrir celle des activités ?
 * Oui si un projet vient d'être choisi et que l'activité actuelle n'est plus valable (ou absente).
 */
export function shouldChainToActivity(newProjectId: number | undefined, keptActivityId: number | undefined): boolean {
  return newProjectId !== undefined && keptActivityId === undefined;
}

/** Journée « complète » : cible atteinte et aucune entrée sans projet ou activité. */
export function isDayComplete(totalMinutes: number, targetMinutes: number, incompleteCount: number): boolean {
  return targetMinutes > 0 && totalMinutes >= targetMinutes && incompleteCount === 0;
}

/** Minutes par source pour la barre de progression d'une journée (ordre stable des sources). */
export function minutesBySource<S extends string>(items: { source: S; minutes: number }[], order: readonly S[]): { source: S; minutes: number }[] {
  const m = new Map<S, number>();
  for (const it of items) m.set(it.source, (m.get(it.source) ?? 0) + it.minutes);
  return order.filter((s) => (m.get(s) ?? 0) > 0).map((s) => ({ source: s, minutes: m.get(s)! }));
}

/** Où mène un clic sur une entrée GitHub ou Agenda du Planning (récap) : la page source, au bon endroit. */
export type PlanNavigation =
  | { page: "github"; date: string; bucket: string }
  | { page: "agenda"; date: string; eventId: string };

export function planNavigation(draft: Pick<DraftEntry, "id" | "date" | "source">): PlanNavigation | null {
  if (draft.source === "calendar" && draft.id.startsWith("calendar:")) {
    return { page: "agenda", date: draft.date, eventId: draft.id.slice("calendar:".length) };
  }
  if (draft.source === "github") {
    const prefix = `github:${draft.date}:`;
    if (draft.id.startsWith(prefix)) {
      return { page: "github", date: draft.date, bucket: draft.id.slice(prefix.length).replace(/:\d+$/, "") };
    }
  }
  return null;
}

/** Les entrées GitHub et Agenda se règlent sur leur page ; le Planning n'édite que le reste. */
export const editableInPlanning = (source: Source | "kimai") => source !== "github" && source !== "calendar" && source !== "kimai";

/**
 * Barre de temps d'une journée en quatre états : enregistré dans Kimai, renseigné (projet + activité,
 * pas encore envoyé), « À définir » (sans projet ou activité), reste non couvert.
 * Pourcentages sur max(cible, total) : jamais plus de 100 %.
 */
export function dayMeter(recordedMinutes: number, pendingMinutes: number, toDefineMinutes: number, targetMinutes: number) {
  const total = recordedMinutes + pendingMinutes + toDefineMinutes;
  const remaining = Math.max(0, targetMinutes - total);
  const scale = Math.max(targetMinutes, total, 1);
  const pct = (m: number) => Math.round((m / scale) * 10000) / 100;
  return {
    recorded: recordedMinutes,
    pending: pendingMinutes,
    toDefine: toDefineMinutes,
    remaining,
    total,
    over: Math.max(0, total - targetMinutes),
    /** « Complet » : cible atteinte et rien d'« À définir ». */
    complete: remaining === 0 && toDefineMinutes === 0,
    recordedPct: pct(recordedMinutes),
    pendingPct: pct(pendingMinutes),
    toDefinePct: pct(toDefineMinutes),
    remainingPct: pct(remaining),
  };
}

/** Récapitulatif avant envoi : entrées envoyables et incomplètes (exclues), regroupées par jour. */
export function reviewSummary(plan: PlannedEntry[]) {
  const sendable = plan.filter((p) => p.status === "to_send");
  const incomplete = plan.filter((p) => p.status === "unmapped");
  const byDay = new Map<string, { sendable: PlannedEntry[]; incomplete: PlannedEntry[] }>();
  for (const p of [...sendable, ...incomplete]) {
    const d = byDay.get(p.entry.date) ?? { sendable: [], incomplete: [] };
    (p.status === "to_send" ? d.sendable : d.incomplete).push(p);
    byDay.set(p.entry.date, d);
  }
  const days = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, d]) => ({
      date,
      sendable: d.sendable.sort((a, b) => a.entry.start.localeCompare(b.entry.start)),
      incomplete: d.incomplete.sort((a, b) => a.entry.start.localeCompare(b.entry.start)),
    }));
  return {
    days,
    sendable,
    incomplete,
    sendableMinutes: sendable.reduce((s, p) => s + p.entry.durationMinutes, 0),
  };
}

/** Filtre d'une journée du Récapitulatif : déjà dans Kimai, renseigné, ou à définir. */
export type DayFilter = "recorded" | "pending" | "todefine";

export function cardState(c: { source: string; missing: readonly unknown[] }): DayFilter {
  if (c.source === "kimai") return "recorded";
  return c.missing.length > 0 ? "todefine" : "pending";
}

/** Cartes affichées pour une journée selon son filtre (aucun filtre = toutes). */
export function filterDayCards<T extends { source: string; missing: readonly unknown[] }>(cards: T[], filter: DayFilter | null | undefined): T[] {
  return filter ? cards.filter((c) => cardState(c) === filter) : cards;
}

/** Un seul filtre à la fois : recliquer le filtre actif le retire, cliquer l'autre bascule. */
export const toggleDayFilter = (current: DayFilter | null | undefined, clicked: DayFilter): DayFilter | null =>
  current === clicked ? null : clicked;

/** Voile « Complété » : journée complète, non absente, et pas rouverte avec « Modifier ». */
export const shouldVeil = (complete: boolean, absent: boolean, unlocked: boolean) => complete && !absent && !unlocked;

/** Sources masquables dans le Récapitulatif (les absences et saisies manuelles suivent « Patterns »). */
export type SourceFilter = "github" | "calendar" | "kimai" | "pattern";
export const sourceFilterOf = (source: string): SourceFilter =>
  source === "github" || source === "calendar" || source === "kimai" ? source : "pattern";

/** Filtre purement visuel : retire les cartes des sources masquées. */
export function hideSources<T extends { source: string }>(cards: T[], hidden: readonly SourceFilter[]): T[] {
  return hidden.length ? cards.filter((c) => !hidden.includes(sourceFilterOf(c.source))) : cards;
}

/** Jours qui ont au moins une entrée envoyable (seuls ceux-là peuvent être cochés pour l'envoi). */
export function sendableDays(plan: PlannedEntry[]): string[] {
  return [...new Set(plan.filter((p) => p.status === "to_send").map((p) => p.entry.date))].sort();
}

/** Ne garde, pour l'envoi et le récapitulatif, que les jours cochés (les jours exclus disparaissent). */
export function planForDays(plan: PlannedEntry[], excludedDays: readonly string[]): PlannedEntry[] {
  return excludedDays.length ? plan.filter((p) => !excludedDays.includes(p.entry.date)) : plan;
}

/**
 * Voile d'une journée du Récapitulatif :
 * - « kimai » : tout est déjà enregistré dans Kimai (rien à envoyer ni à définir) → « Renseigné sur Kimai », pas de « Modifier » local ;
 * - « complete » : complète dans l'appli mais pas encore (entièrement) envoyée → « Complété » + « Modifier » ;
 * - null : pas de voile (incomplète, absence, ou rouverte avec « Modifier »).
 */
export function dayVeil(opts: {
  recorded: number;
  pending: number;
  toDefine: number;
  target: number;
  absent: boolean;
  unlocked: boolean;
}): "kimai" | "complete" | null {
  const total = opts.recorded + opts.pending + opts.toDefine;
  if (opts.target <= 0 || total < opts.target || opts.toDefine > 0) return null;
  if (opts.pending === 0 && opts.recorded > 0) return opts.unlocked ? null : "kimai";
  if (opts.absent || opts.unlocked) return null;
  return "complete";
}

/** Sélection des jours à envoyer : un jour envoyable est coché sauf s'il a été décoché explicitement. */
export type SendChoices = Record<string, boolean>;
export const isDayChecked = (date: string, sendable: readonly string[], choices: SendChoices) =>
  sendable.includes(date) && choices[date] !== false;

/** « Tous les jours » : coche tout si au moins un jour envoyable est décoché, sinon décoche tout. */
export function toggleAllDays(sendable: readonly string[], choices: SendChoices): SendChoices {
  const allChecked = sendable.every((d) => isDayChecked(d, sendable, choices));
  const next = { ...choices };
  for (const d of sendable) next[d] = !allChecked;
  return next;
}

/**
 * État d'un jour pour le calendrier de semaines : vert « kimai » (cible couverte par Kimai), bleu
 * « pending » (complet dans l'appli, à envoyer), jaune « todefine » (des entrées à compléter),
 * « partial » (commencé mais incomplet), rien sinon.
 */
export type DayStatus = "kimai" | "pending" | "todefine" | "partial";
export function dayStatus(recorded: number, pending: number, toDefine: number, target: number): DayStatus | undefined {
  const total = recorded + pending + toDefine;
  if (toDefine > 0) return "todefine";
  if (target > 0 && total >= target) return pending > 0 ? "pending" : "kimai";
  return total > 0 ? "partial" : undefined;
}

/** Semaine complète dans Kimai : tous les jours travaillés sont verts. */
export const weekComplete = (statuses: (DayStatus | undefined)[]) => statuses.length > 0 && statuses.every((s) => s === "kimai");

/**
 * État d'une semaine (jours travaillés passés ou du jour) : vert si tout est dans Kimai, bleu si tout est
 * complet mais au moins un jour reste à envoyer, jaune s'il reste des trous ou de l'« À définir ».
 */
export function weekStatus(days: (DayStatus | undefined)[]): Exclude<DayStatus, "partial"> | undefined {
  if (!days.length || days.every((d) => d === undefined)) return undefined;
  if (days.every((d) => d === "kimai")) return "kimai";
  if (days.every((d) => d === "kimai" || d === "pending")) return "pending";
  return "todefine";
}

/** Infobulle de synthèse : « 3 j sur Kimai · 1 j à envoyer · 1 j à définir ». */
export function weekSummary(days: (DayStatus | undefined)[]): string {
  const n = (s: DayStatus) => days.filter((d) => d === s).length;
  const missing = days.filter((d) => d === undefined || d === "partial").length;
  return [
    n("kimai") && `${n("kimai")} j sur Kimai`,
    n("pending") && `${n("pending")} j à envoyer`,
    n("todefine") && `${n("todefine")} j à définir`,
    missing && `${missing} j incomplet${missing > 1 ? "s" : ""}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
