import { addDays, minutesToTime, timeToMinutes, toIsoDate } from "./dates";
import type { KimaiTimesheet, NewTimesheet } from "./kimai";
import { AUTOFILL_TAG, type DraftEntry } from "./types";

export type PlanStatus = "to_send" | "already_in_kimai" | "unmapped";

export interface PlannedEntry {
  entry: DraftEntry;
  status: PlanStatus;
  payload?: NewTimesheet;
}

/** Bornes de la semaine au format attendu par GET /api/timesheets (heure locale). */
export function weekRange(monday: Date): { begin: string; end: string } {
  return {
    begin: `${toIsoDate(monday)}T00:00:00`,
    end: `${toIsoDate(addDays(monday, 6))}T23:59:59`,
  };
}

/** "2026-11-26T09:30:00+01:00" → { date: "2026-11-26", start: "09:30" } (heure locale de Kimai). */
export function splitKimaiDate(iso: string): { date: string; start: string } {
  return { date: iso.slice(0, 10), start: iso.slice(11, 16) };
}

export function toPayload(e: DraftEntry): NewTimesheet {
  const startMin = timeToMinutes(e.start);
  return {
    begin: `${e.date}T${e.start}:00`,
    end: `${e.date}T${minutesToTime(startMin + e.durationMinutes)}:00`,
    project: e.kimaiProjectId!,
    activity: e.kimaiActivityId!,
    description: e.label,
    tags: AUTOFILL_TAG,
  };
}

/**
 * Décide, pour chaque entrée du brouillon, si elle doit être envoyée.
 * Idempotence : une entrée est considérée déjà présente dès que Kimai a, le même jour, une entrée sur
 * le même projet et la même activité (l'envoi regroupe tout un jour+projet+activité en une entrée).
 */
export function planWeek(drafts: DraftEntry[], existing: KimaiTimesheet[]): PlannedEntry[] {
  const keys = new Set(
    existing.map((t) => {
      const { date } = splitKimaiDate(t.begin);
      return `${date}|${t.project}|${t.activity}`;
    }),
  );
  return drafts.map((entry) => {
    if (entry.kimaiProjectId === undefined || entry.kimaiActivityId === undefined) {
      return { entry, status: "unmapped" };
    }
    const key = `${entry.date}|${entry.kimaiProjectId}|${entry.kimaiActivityId}`;
    // Un complément manuel couvre le temps restant du jour : il ne doit pas être écarté parce que le même projet + activité existe déjà.
    if (!entry.id.startsWith("manual-fill:") && keys.has(key)) return { entry, status: "already_in_kimai" };
    return { entry, status: "to_send", payload: toPayload(entry) };
  });
}
