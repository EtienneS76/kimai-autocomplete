import type { IsoWeekday } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromIsoDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoWeekday(d: Date): IsoWeekday {
  return (((d.getDay() + 6) % 7) + 1) as IsoWeekday;
}

/** Lundi de la semaine contenant `d`, à minuit heure locale. */
export function startOfWeek(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() - (isoWeekday(r) - 1));
  return r;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Les 7 dates (lundi → dimanche) de la semaine commençant à `monday`. */
export function weekDates(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} h` : `${h} h ${pad(m)}`;
}

export const WEEKDAY_LABELS: Record<IsoWeekday, string> = {
  1: "Lun",
  2: "Mar",
  3: "Mer",
  4: "Jeu",
  5: "Ven",
  6: "Sam",
  7: "Dim",
};

/** Durée courte : « 30 min », « 1 h », « 1 h 30 ». */
export function formatShortDuration(min: number): string {
  return min < 60 ? `${min} min` : formatDuration(min);
}

/** Jour court : « Lun 23 ». */
export function shortDayLabel(isoDate: string): string {
  const d = fromIsoDate(isoDate);
  return `${WEEKDAY_LABELS[isoWeekday(d)]} ${d.getDate()}`;
}

/**
 * Numéro de semaine ISO 8601 : la semaine 1 est celle qui contient le premier jeudi de l'année.
 * L'année ISO peut différer de l'année civile (ex. le 29/12/2025 est en semaine 1 de 2026).
 */
export function isoWeekNumber(d: Date): { week: number; year: number } {
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  thursday.setDate(thursday.getDate() + 4 - isoWeekday(thursday));
  const year = thursday.getFullYear();
  const jan1 = new Date(year, 0, 1);
  const days = Math.round((thursday.getTime() - jan1.getTime()) / 86400000);
  return { week: Math.floor(days / 7) + 1, year };
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/**
 * « novembre 2026 – Semaine 48 », ou « novembre – décembre 2026 – Semaine 49 » si la semaine
 * chevauche deux mois (« décembre 2026 – janvier 2027 » sur deux années).
 */
export function weekTitle(monday: Date): string {
  const sunday = addDays(monday, 6);
  const { week } = isoWeekNumber(monday);
  const m1 = MONTHS[monday.getMonth()];
  const m2 = MONTHS[sunday.getMonth()];
  const months =
    monday.getMonth() === sunday.getMonth()
      ? `${m1} ${monday.getFullYear()}`
      : monday.getFullYear() === sunday.getFullYear()
        ? `${m1} – ${m2} ${sunday.getFullYear()}`
        : `${m1} ${monday.getFullYear()} – ${m2} ${sunday.getFullYear()}`;
  return `${months} – Semaine ${week}`;
}

/** « du 23 au 29 nov. » / « du 30 nov. au 6 déc. ». */
export function weekRangeLabel(monday: Date): string {
  const sunday = addDays(monday, 6);
  const short = (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return monday.getMonth() === sunday.getMonth()
    ? `du ${monday.getDate()} au ${short(sunday)}`
    : `du ${short(monday)} au ${short(sunday)}`;
}

/** Lundis des semaines qui touchent le mois (lignes d'un calendrier mensuel). */
export function monthWeeks(year: number, month: number): Date[] {
  const first = startOfWeek(new Date(year, month, 1));
  const last = new Date(year, month + 1, 0);
  const out: Date[] = [];
  for (let m = first; m <= last; m = addDays(m, 7)) out.push(m);
  return out;
}

const DAY_NAMES: Record<IsoWeekday, string> = {
  1: "Lundi",
  2: "Mardi",
  3: "Mercredi",
  4: "Jeudi",
  5: "Vendredi",
  6: "Samedi",
  7: "Dimanche",
};

/** Jour complet : « Lundi 23 ». */
export function longDayLabel(isoDate: string): string {
  const d = fromIsoDate(isoDate);
  return `${DAY_NAMES[isoWeekday(d)]} ${d.getDate()}`;
}

/** Lundi → vendredi d'une semaine (calendrier de semaines, sans le week-end). */
export function weekdayDates(monday: Date): string[] {
  return Array.from({ length: 5 }, (_, i) => toIsoDate(addDays(monday, i)));
}
