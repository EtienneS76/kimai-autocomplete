/** Statistiques des barres du Rapport GitHub (une couleur = un projet Kimai). */

export interface DayLike {
  future?: boolean;
  buckets: { kimaiProjectId?: number; kimaiActivityId?: number; minutes: number }[];
}

/**
 * Couleur d'un temps du Rapport : celle du projet Kimai seulement s'il est complet (projet + activité) ;
 * sinon il est « À définir » et prend la couleur « à définir » (undefined ici).
 */
export function colorKey(projectId?: number, activityId?: number): number | undefined {
  return projectId === undefined || activityId === undefined ? undefined : projectId % 8;
}

/** Clé d'un segment : le projet Kimai, ou « none » pour le temps à définir (projet ou activité manquant). */
export const segmentKey = (projectId?: number, activityId?: number) =>
  projectId === undefined || activityId === undefined ? "none" : String(projectId);

/** Part du segment dans la journée, en pourcentage entier. */
export function sharePercent(segmentMinutes: number, dayTotal: number): number {
  return dayTotal > 0 ? Math.round((segmentMinutes / dayTotal) * 100) : 0;
}

/**
 * Totaux de la semaine par projet et nombre de jours travaillés (jours passés ou du jour, non absents :
 * ceux que le Rapport répartit). Moyenne = total du projet ÷ jours travaillés.
 */
export function weekProjectStats(days: DayLike[]): {
  totals: Map<string, number>;
  workedDays: number;
  average: (key: string) => number;
} {
  const totals = new Map<string, number>();
  let workedDays = 0;
  for (const d of days) {
    if (d.future) continue;
    workedDays++;
    for (const b of d.buckets) {
      const k = segmentKey(b.kimaiProjectId, b.kimaiActivityId);
      totals.set(k, (totals.get(k) ?? 0) + b.minutes);
    }
  }
  return {
    totals,
    workedDays,
    average: (key) => (workedDays > 0 ? Math.round((totals.get(key) ?? 0) / workedDays) : 0),
  };
}

/** Couleur d'un segment de barre à partir de sa clé : la même que celle des pastilles de ses issues. */
export const segmentColorKey = (key: string): number | undefined => (key === "none" ? undefined : Number(key) % 8);

/**
 * État d'une colonne du Rapport :
 * - « future » / « absent » ;
 * - « kimai » : rien à répartir ET la cible est couverte par des temps réellement enregistrés dans Kimai ;
 * - « busy » : rien à répartir parce que la journée est occupée par des patterns, réunions ou absences
 *   (pas encore dans Kimai) : ce n'est pas « Renseigné sur Kimai » ;
 * - « active » : du temps GitHub est réparti.
 */
export function reportDayState(
  day: { future?: boolean; buckets: { minutes: number }[] } | undefined,
  absent: boolean,
  kimaiMinutes = 0,
  targetMinutes = 0,
): "future" | "absent" | "kimai" | "busy" | "active" {
  if (day?.future) return "future";
  if (absent) return "absent";
  const total = day?.buckets.reduce((s, b) => s + b.minutes, 0) ?? 0;
  if (total > 0) return "active";
  return targetMinutes > 0 && kimaiMinutes >= targetMinutes ? "kimai" : "busy";
}

/** Minutes réellement enregistrées dans Kimai pour un jour (date locale de début de l'entrée). */
export function kimaiMinutesOn(entries: { begin: string; duration?: number | null }[], isoDate: string): number {
  return Math.round(
    entries.filter((e) => e.begin.slice(0, 10) === isoDate).reduce((s, e) => s + (e.duration ?? 0), 0) / 60,
  );
}
