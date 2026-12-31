import { minutesToTime, timeToMinutes, isoWeekday, toIsoDate, weekDates } from "./dates";
import { freeSlots, type Busy } from "./allocation";
import type { DraftEntry, IsoWeekday, ManualFill, Pattern } from "./types";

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
      if (!p.enabled || p.mode === "fill" || !p.days.includes(wd)) continue;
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

interface FillRequest {
  id: string;
  date: string;
  start: string;
  label: string;
  source: DraftEntry["source"];
  kimaiProjectId?: number;
  kimaiActivityId?: number;
  /** Durée fixe saisie pour un complément ; absent = part du temps restant. */
  minutes?: number;
}

/** Minutes réellement occupées dans la journée (les chevauchements ne comptent qu'une fois). */
function occupiedMinutes(date: string, busy: Busy[]): number {
  return 24 * 60 - freeSlots(date, busy, 0, 24 * 60).reduce((sum, [a, b]) => sum + b - a, 0);
}

/**
 * Développe les compléments dynamiques après les autres entrées.
 * Plusieurs compléments sur un même jour se partagent exactement le temps restant.
 */
export function expandFills(
  patterns: Pattern[],
  manualFills: ManualFill[],
  monday: Date,
  workDays: IsoWeekday[],
  targetMinutes: number,
  busy: Busy[],
  absences: readonly string[] = [],
): DraftEntry[] {
  const requests: FillRequest[] = [];
  for (const day of weekDates(monday)) {
    const wd = isoWeekday(day);
    if (!workDays.includes(wd)) continue;
    const date = toIsoDate(day);
    if (absences.includes(date)) continue;
    for (const p of patterns) {
      if (!p.enabled || p.mode !== "fill" || !p.days.includes(wd)) continue;
      requests.push({
        id: `pattern:${p.id}:${date}`,
        date,
        start: p.start,
        label: p.label,
        source: "pattern",
        kimaiProjectId: p.kimaiProjectId,
        kimaiActivityId: p.kimaiActivityId,
      });
    }
    requests.push(
      ...manualFills
        .filter((f) => f.date === date)
        .map((f): FillRequest => ({ ...f, source: "manual" })),
    );
  }

  const placed: DraftEntry[] = [];
  for (const date of [...new Set(requests.map((r) => r.date))].sort()) {
    const dayRequests = requests.filter((r) => r.date === date);
    const remaining = Math.max(0, targetMinutes - occupiedMinutes(date, busy));
    if (remaining === 0) continue;
    // Durée fixe (complément saisi) d'abord, dans la limite du temps restant ; le reste se partage.
    const shares = new Map<string, number>();
    let left = remaining;
    for (const r of dayRequests.filter((r) => r.minutes !== undefined)) {
      const s = Math.min(r.minutes!, left);
      shares.set(r.id, s);
      left -= s;
    }
    const flexible = dayRequests.filter((r) => r.minutes === undefined);
    const baseShare = Math.floor(left / Math.max(flexible.length, 1));
    let extra = flexible.length > 0 ? left % flexible.length : 0;
    for (const r of flexible) shares.set(r.id, baseShare + (extra-- > 0 ? 1 : 0));
    const dayBusy = busy.filter((b) => b.date === date);

    dayRequests.forEach((request) => {
      const share = shares.get(request.id) ?? 0;
      if (share <= 0) return;
      const preferred = timeToMinutes(request.start);
      let slots = [
        ...freeSlots(date, dayBusy, preferred, 24 * 60),
        ...freeSlots(date, dayBusy, 0, preferred),
      ];
      let need = share;
      let part = 0;
      while (need > 0 && slots.length) {
        const [start, end] = slots.shift()!;
        const minutes = Math.min(need, end - start);
        placed.push({
          id: `${request.id}:${part++}`,
          date,
          start: minutesToTime(start),
          durationMinutes: minutes,
          label: request.label,
          source: request.source,
          kimaiProjectId: request.kimaiProjectId,
          kimaiActivityId: request.kimaiActivityId,
        });
        const added = { date, start: minutesToTime(start), durationMinutes: minutes };
        dayBusy.push(added);
        need -= minutes;
      }
    });
  }
  return placed.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

/** Aucun pattern par défaut : chacun crée les siens (créneaux répétés absents de l'agenda). */
export const DEFAULT_PATTERNS: Pattern[] = [];

/** Retire samedi et dimanche des patterns enregistrés (les patterns ne portent que sur lun → ven). */
export function weekdaysOnly(patterns: Pattern[]): Pattern[] {
  return patterns.map((p) =>
    p.days.some((d) => d > 5) ? { ...p, days: p.days.filter((d) => d <= 5) } : p,
  );
}
