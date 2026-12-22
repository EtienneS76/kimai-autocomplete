import { normalizeText, type Referential } from "./referential";
import type { DraftEntry, Settings } from "./types";

/** Heure de début de l'entrée d'absence proposée. */
export const ABSENCE_START = "09:00";
export const ABSENCE_LABEL = "Absence";

/** Début des noms du projet et de l'activité d'absence par défaut (casse et accents ignorés). */
export const DEFAULT_ABSENCE_PROJECT = "Absence";
export const PREVIOUS_DEFAULT_ABSENCE_PROJECT = "Interne (transfert de compétences, onboarding, recrutement";
export const DEFAULT_ABSENCE_ACTIVITY = "Congés/Absences";

export const absenceDraftId = (date: string) => `absence:${date}`;

export function isPreviousDefaultAbsenceProject(name: string): boolean {
  return normalizeText(name).startsWith(
    normalizeText(PREVIOUS_DEFAULT_ABSENCE_PROJECT),
  );
}

/** Projet et activité d'absence par défaut trouvés dans le référentiel (undefined si absents). */
export function findDefaultAbsence(ref: Referential): {
  projectId?: number;
  activityId?: number;
} {
  const startsWith = (name: string, prefix: string) => normalizeText(name).startsWith(normalizeText(prefix));
  const project = ref.projects.find((p) => startsWith(p.name, DEFAULT_ABSENCE_PROJECT));
  const activity = ref.activities.find(
    (a) =>
      startsWith(a.name, DEFAULT_ABSENCE_ACTIVITY) &&
      (a.project === null || (project !== undefined && a.project === project.id)),
  );
  return { projectId: project?.id, activityId: activity?.id };
}

/**
 * Jours d'absence : toutes les entrées proposées ce jour-là (patterns, agenda…) sont retirées
 * et remplacées par une seule entrée « Absence » de la durée cible du jour, à 09:00.
 * Seules les dates de `weekDates` (la semaine affichée) reçoivent une entrée d'absence.
 */
export function applyAbsences(
  drafts: DraftEntry[],
  absences: readonly string[],
  settings: Pick<Settings, "dailyTargetHours" | "absenceProjectId" | "absenceActivityId">,
  weekDates: readonly string[],
): DraftEntry[] {
  const absent = new Set(absences.filter((d) => weekDates.includes(d)));
  if (absent.size === 0) return drafts;
  const kept = drafts.filter((d) => !absent.has(d.date));
  const added: DraftEntry[] = [...absent].sort().map((date) => ({
    id: absenceDraftId(date),
    date,
    start: ABSENCE_START,
    durationMinutes: Math.round(settings.dailyTargetHours * 60),
    label: ABSENCE_LABEL,
    source: "absence",
    kimaiProjectId: settings.absenceProjectId,
    kimaiActivityId: settings.absenceActivityId,
  }));
  return [...kept, ...added].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
