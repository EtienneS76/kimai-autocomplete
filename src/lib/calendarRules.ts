import { isoWeekday, fromIsoDate, timeToMinutes } from "./dates";
import type { CalendarEvent } from "./calendar";
import type { DraftEntry, IsoWeekday } from "./types";

/** Règle de tri des réunions : si le titre correspond, on range dans ce projet / cette activité, ou on ignore. */
export interface CalendarRule {
  id: string;
  /** Texte recherché dans le titre (insensible à la casse), ou expression régulière. */
  match: string;
  isRegex: boolean;
  action: "map" | "ignore";
  kimaiProjectId?: number;
  kimaiActivityId?: number;
  /** « Ranger dans » : durée imposée en minutes (appliquée après la fusion des créneaux consécutifs). */
  durationMinutes?: number;
}

export function ruleMatches(rule: CalendarRule, title: string): boolean {
  if (!rule.match.trim()) return false;
  if (rule.isRegex) {
    try {
      return new RegExp(rule.match, "i").test(title);
    } catch {
      return false;
    }
  }
  return title.toLowerCase().includes(rule.match.trim().toLowerCase());
}

/** Première règle qui correspond au titre (l'ordre de la liste compte). */
export function findRule(rules: CalendarRule[], title: string): CalendarRule | undefined {
  return rules.find((r) => ruleMatches(r, title));
}

function overlaps(a: { date: string; start: string; durationMinutes: number }, b: typeof a): boolean {
  if (a.date !== b.date) return false;
  const a0 = timeToMinutes(a.start);
  const b0 = timeToMinutes(b.start);
  return a0 < b0 + b.durationMinutes && b0 < a0 + a.durationMinutes;
}

/** Affectation d'une réunion précise (sans règle) : projet, activité, durée éventuelle. */
export interface CalendarAssignment {
  kimaiProjectId?: number;
  kimaiActivityId?: number;
  durationMinutes?: number;
}
/** Clé = id d'occurrence (uid@début ISO, voir CalendarEvent.id). */
export type CalendarOverrides = Record<string, CalendarAssignment>;

/** Affectation ponctuelle d'une réunion, en tenant compte des créneaux fusionnés. */
export function overrideFor(ev: CalendarEvent, overrides: CalendarOverrides): CalendarAssignment | undefined {
  for (const id of ev.sourceIds ?? [ev.id]) if (overrides[id]) return overrides[id];
  return undefined;
}

export interface CalendarDrafts {
  drafts: DraftEntry[];
  /** Réunions écartées, au cas par cas ou par une règle « Ignorer ». */
  ignored: CalendarEvent[];
  /** Réunions déjà couvertes par un pattern (ex. le daily). */
  coveredByPattern: CalendarEvent[];
}

/**
 * Transforme les réunions en entrées du brouillon.
 * Un pattern a priorité sur une réunion qui le chevauche, pour ne pas compter le daily deux fois.
 */
export function calendarDrafts(
  events: CalendarEvent[],
  rules: CalendarRule[],
  patternDrafts: DraftEntry[],
  workDays: IsoWeekday[],
  /** Occurrences ignorées au cas par cas (ids CalendarEvent : uid@début ISO). */
  ignoredEventIds: readonly string[] = [],
  /** Affectations ponctuelles : prioritaires sur les règles (mais pas sur « ignorer cette fois »). */
  overrides: CalendarOverrides = {},
): CalendarDrafts {
  const result: CalendarDrafts = { drafts: [], ignored: [], coveredByPattern: [] };
  const ignoredIds = new Set(ignoredEventIds);
  for (const ev of events) {
    if (!workDays.includes(isoWeekday(fromIsoDate(ev.date)))) continue;
    if ((ev.sourceIds ?? [ev.id]).some((id) => ignoredIds.has(id))) {
      result.ignored.push(ev);
      continue;
    }
    const assigned = overrideFor(ev, overrides);
    const rule = assigned ? undefined : findRule(rules, ev.title);
    if (rule?.action === "ignore") {
      result.ignored.push(ev);
      continue;
    }
    const durationMinutes =
      assigned?.durationMinutes && assigned.durationMinutes > 0
        ? Math.round(assigned.durationMinutes)
        : effectiveDuration(ev, rule);
    if (patternDrafts.some((p) => overlaps(p, { ...ev, durationMinutes }))) {
      result.coveredByPattern.push(ev);
      continue;
    }
    result.drafts.push({
      id: calendarDraftId(ev.id),
      date: ev.date,
      start: ev.start,
      durationMinutes,
      label: ev.title,
      source: "calendar",
      kimaiProjectId: assigned ? assigned.kimaiProjectId : rule?.kimaiProjectId,
      kimaiActivityId: assigned ? assigned.kimaiActivityId : rule?.kimaiActivityId,
    });
  }
  return result;
}

/** Identifiant d'entrée du brouillon pour une réunion, et l'inverse. */
export const calendarDraftId = (eventId: string) => `calendar:${eventId}`;
export const eventIdFromDraftId = (draftId: string): string | undefined =>
  draftId.startsWith("calendar:") ? draftId.slice("calendar:".length) : undefined;

/**
 * Règle « Toujours ignorer » pour un titre de réunion. Elle est placée en tête de liste
 * pour l'emporter sur une règle « Ranger dans » qui correspondrait aussi.
 */
export function withIgnoreRule(rules: CalendarRule[], title: string, id: string): CalendarRule[] {
  return [{ id, match: title.trim(), isRegex: false, action: "ignore" }, ...rules];
}

/** Durée retenue pour une réunion : celle imposée par la règle « Ranger dans », sinon la sienne. */
export function effectiveDuration(ev: CalendarEvent, rule: CalendarRule | undefined): number {
  const forced = rule?.action === "map" ? rule.durationMinutes : undefined;
  return forced !== undefined && forced > 0 ? Math.round(forced) : ev.durationMinutes;
}
