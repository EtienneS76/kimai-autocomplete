import { applyAbsences } from "./absences";
import type { Busy } from "./allocation";
import type { CalendarEvent } from "./calendar";
import { calendarDrafts, type CalendarOverrides, type CalendarRule } from "./calendarRules";
import { fromIsoDate, isoWeekday, toIsoDate, weekDates } from "./dates";
import type { KimaiTimesheet } from "./kimai";
import { expandFills, expandPatterns } from "./patterns";
import { splitKimaiDate } from "./sync";
import type { DraftEntry, ManualFill, Pattern, Settings } from "./types";

/** Brouillon hors GitHub : patterns + réunions d'agenda, puis absences. */
export function baseDrafts(input: {
  monday: Date;
  settings: Settings;
  patterns: Pattern[];
  events: CalendarEvent[];
  rules: CalendarRule[];
  ignoredEvents: string[];
  absences: string[];
  calendarOverrides?: CalendarOverrides;
  existing?: KimaiTimesheet[];
  manualFills?: ManualFill[];
}): { drafts: DraftEntry[]; patternDrafts: DraftEntry[]; calendar: ReturnType<typeof calendarDrafts> } {
  const { monday, settings } = input;
  const patternDrafts = expandPatterns(input.patterns, monday, settings.workDays);
  const calendar = calendarDrafts(
    input.events,
    input.rules,
    patternDrafts,
    settings.workDays,
    input.ignoredEvents,
    input.calendarOverrides ?? {},
  );
  const drafts = applyAbsences(
    [...patternDrafts, ...calendar.drafts].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)),
    input.absences,
    settings,
    weekDates(monday).map(toIsoDate),
  );
  const fillDrafts = expandFills(
    input.patterns,
    input.manualFills ?? [],
    monday,
    settings.workDays,
    Math.round(settings.dailyTargetHours * 60),
    busyFrom(input.existing ?? [], drafts),
    input.absences,
  );
  return {
    drafts: [...drafts, ...fillDrafts].sort((a, b) =>
      (a.date + a.start).localeCompare(b.date + b.start),
    ),
    patternDrafts,
    calendar,
  };
}

/** Créneaux occupés : entrées déjà dans Kimai + brouillon (patterns, réunions, absences). */
export function busyFrom(existing: KimaiTimesheet[], drafts: DraftEntry[]): Busy[] {
  // Une entrée du brouillon déjà représentée dans Kimai (même jour + projet + activité, cf. planWeek)
  // n'est pas comptée une seconde fois : sinon le temps restant pour GitHub serait sous-estimé.
  const inKimai = new Set(existing.map((t) => `${splitKimaiDate(t.begin).date}|${t.project}|${t.activity}`));
  return [
    ...existing.map((t) => ({ ...splitKimaiDate(t.begin), durationMinutes: Math.round((t.duration ?? 0) / 60) })),
    ...drafts
      .filter((d) => !inKimai.has(`${d.date}|${d.kimaiProjectId}|${d.kimaiActivityId}`))
      .map((d) => ({ date: d.date, start: d.start, durationMinutes: d.durationMinutes })),
  ];
}

/** Jours ouvrés non absents de la semaine, où GitHub complète le temps restant. */
export function githubDays(monday: Date, settings: Settings, absences: string[]): string[] {
  return weekDates(monday)
    .map(toIsoDate)
    .filter((d) => settings.workDays.includes(isoWeekday(fromIsoDate(d))) && !absences.includes(d));
}
