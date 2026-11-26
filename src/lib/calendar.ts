import ICAL from "ical.js";
import { addDays, minutesToTime, timeToMinutes, toIsoDate } from "./dates";

/** Une occurrence de réunion dans la semaine, en heure locale. */
export interface CalendarEvent {
  /** Identifiant stable de l'occurrence (UID + début). */
  id: string;
  title: string;
  date: string;
  start: string;
  durationMinutes: number;
  /** Ids des occurrences fusionnées dans celle-ci (voir mergeConsecutive), elle comprise. */
  sourceIds?: string[];
}

export interface ParseOptions {
  /** Ton adresse e-mail : les réunions que tu as refusées sont ignorées. */
  ownerEmail?: string;
}

const MAX_OCCURRENCES = 5000;

function isDeclinedBy(event: ICAL.Event, email: string | undefined): boolean {
  if (!email) return false;
  const target = `mailto:${email.trim().toLowerCase()}`;
  return event.attendees.some(
    (a) =>
      String(a.getFirstValue()).toLowerCase() === target &&
      String(a.getParameter("partstat") ?? "").toUpperCase() === "DECLINED",
  );
}

function isSkipped(event: ICAL.Event, opts: ParseOptions): boolean {
  const c = event.component;
  const status = String(c.getFirstPropertyValue("status") ?? "").toUpperCase();
  const transp = String(c.getFirstPropertyValue("transp") ?? "").toUpperCase();
  return status === "CANCELLED" || transp === "TRANSPARENT" || isDeclinedBy(event, opts.ownerEmail);
}

function toOccurrence(
  event: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time,
  weekStart: Date,
  weekEnd: Date,
): CalendarEvent | null {
  if (start.isDate) return null; // journée entière
  const s = start.toJSDate();
  const e = end.toJSDate();
  if (s >= weekEnd || s < weekStart) return null;
  const minutes = Math.round((e.getTime() - s.getTime()) / 60000);
  if (minutes <= 0 || minutes > 12 * 60) return null;
  return {
    id: `${event.uid}@${s.toISOString()}`,
    title: (event.summary || "(sans titre)").trim(),
    date: toIsoDate(s),
    start: minutesToTime(s.getHours() * 60 + s.getMinutes()),
    durationMinutes: minutes,
  };
}

/** Lit un fichier iCal et renvoie les réunions de la semaine commençant à `monday`. */
export function parseIcs(ics: string, monday: Date, opts: ParseOptions = {}): CalendarEvent[] {
  const root = new ICAL.Component(ICAL.parse(ics));
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(tz);
  }

  const weekStart = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate());
  const weekEnd = addDays(weekStart, 7);

  // Regroupe chaque série avec ses exceptions (occurrences déplacées ou modifiées).
  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const comp of root.getAllSubcomponents("vevent")) {
    const ev = new ICAL.Event(comp);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) {
    const master = masters.get(ex.uid);
    if (master) master.relateException(ex);
    else masters.set(`${ex.uid}#${ex.recurrenceId}`, ex);
  }

  const out: CalendarEvent[] = [];
  for (const ev of masters.values()) {
    if (!ev.isRecurring()) {
      if (isSkipped(ev, opts)) continue;
      const o = toOccurrence(ev, ev.startDate, ev.endDate, weekStart, weekEnd);
      if (o) out.push(o);
      continue;
    }
    const it = ev.iterator();
    for (let i = 0; i < MAX_OCCURRENCES; i++) {
      const next = it.next();
      if (!next) break;
      const details = ev.getOccurrenceDetails(next);
      if (details.startDate.toJSDate() >= weekEnd) break;
      if (isSkipped(details.item, opts)) continue;
      const o = toOccurrence(details.item, details.startDate, details.endDate, weekStart, weekEnd);
      if (o) out.push(o);
    }
  }
  return mergeConsecutive(out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)));
}

/** Écart maximal (en minutes) entre deux réunions de même titre pour les fusionner. */
export const MERGE_GAP_MINUTES = 5;

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Fusionne les réunions de même titre, le même jour, qui se suivent (écart ≤ 5 min ou chevauchement),
 * ex. deux créneaux « Daily » de 15 min à 09:30 et 09:45 → un seul bloc 09:30 – 10:00.
 * L'id de la première occurrence est conservé ; `sourceIds` liste toutes les occurrences fusionnées.
 */
export function mergeConsecutive(events: CalendarEvent[]): CalendarEvent[] {
  const sorted = [...events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const out: CalendarEvent[] = [];
  for (const ev of sorted) {
    const prev = [...out]
      .reverse()
      .find((p) => p.date === ev.date && sameTitle(p.title, ev.title));
    if (prev) {
      const prevStart = timeToMinutes(prev.start);
      const prevEnd = prevStart + prev.durationMinutes;
      const start = timeToMinutes(ev.start);
      if (start - prevEnd <= MERGE_GAP_MINUTES && start >= prevStart) {
        prev.durationMinutes = Math.max(prevEnd, start + ev.durationMinutes) - prevStart;
        prev.sourceIds = [...(prev.sourceIds ?? [prev.id]), ...(ev.sourceIds ?? [ev.id])];
        continue;
      }
    }
    out.push({ ...ev });
  }
  return out;
}
