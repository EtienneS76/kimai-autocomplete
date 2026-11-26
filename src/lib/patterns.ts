import { isoWeekday, toIsoDate, weekDates } from "./dates";
import type { DraftEntry, IsoWeekday, Pattern } from "./types";

/** Développe les patterns actifs en entrées pour la semaine commençant à `monday`. */
export function expandPatterns(
  patterns: Pattern[],
  monday: Date,
  workDays: IsoWeekday[],
): DraftEntry[] {
  const entries: DraftEntry[] = [];
  for (const day of weekDates(monday)) {
    const wd = isoWeekday(day);
    if (!workDays.includes(wd)) continue;
    const date = toIsoDate(day);
    for (const p of patterns) {
      if (!p.enabled || !p.days.includes(wd)) continue;
      entries.push({
        id: `pattern:${p.id}:${date}`,
        date,
        start: p.start,
        durationMinutes: p.durationMinutes,
        label: p.label,
        source: "pattern",
        kimaiProjectId: p.kimaiProjectId,
        kimaiActivityId: p.kimaiActivityId,
      });
    }
  }
  return entries.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

/** Aucun pattern par défaut : chacun crée les siens (créneaux répétés absents de l'agenda). */
export const DEFAULT_PATTERNS: Pattern[] = [];

/** Retire samedi et dimanche des patterns enregistrés (les patterns ne portent que sur lun → ven). */
export function weekdaysOnly(patterns: Pattern[]): Pattern[] {
  return patterns.map((p) =>
    p.days.some((d) => d > 5) ? { ...p, days: p.days.filter((d) => d <= 5) } : p,
  );
}
