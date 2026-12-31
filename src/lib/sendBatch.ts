import { minutesToTime, timeToMinutes } from "./dates";
import type { KimaiTimesheet, NewTimesheet } from "./kimai";
import { splitKimaiDate, type PlannedEntry, type PlanStatus } from "./sync";
import { AUTOFILL_TAG, type DetailLine, type DraftEntry, type Source } from "./types";

/**
 * Une entrée réellement envoyée à Kimai : tout le temps d'un jour sur un même projet + activité.
 * La vue hebdomadaire de Kimai fait une ligne par (projet, activité, description) : regrouper et
 * laisser la description vide (par défaut) donne une seule ligne par projet + activité.
 */
export interface BatchEntry {
  key: string;
  date: string;
  start: string;
  durationMinutes: number;
  kimaiProjectId: number;
  kimaiActivityId: number;
  /** Libellés d'origine (issues, réunions…), pour le récapitulatif et la description détaillée. */
  labels: string[];
  sources: Source[];
  /** Entrées du brouillon regroupées ici. */
  entryIds: string[];
  /** Entrée Kimai existante à mettre à jour (description) au lieu d'en créer une. */
  updateId?: number;
  payload: NewTimesheet;
}

/**
 * Regroupe les entrées à envoyer par jour + projet + activité. Les blocs d'un jour sont posés
 * bout à bout à partir de la première heure de début du jour (ordre d'apparition), sans chevauchement.
 * Description vide par défaut ; avec `includeDetail`, la liste des libellés.
 */
export function buildSendBatch(
  toSend: PlannedEntry[],
  opts: { includeDetail?: boolean; existing?: KimaiTimesheet[] } = {},
): BatchEntry[] {
  const byDay = new Map<string, DraftEntry[]>();
  const statusById = new Map<string, PlanStatus>();
  for (const p of toSend) {
    if (p.status !== "to_send" && p.status !== "already_in_kimai") continue;
    statusById.set(p.entry.id, p.status);
    const list = byDay.get(p.entry.date) ?? [];
    list.push(p.entry);
    byDay.set(p.entry.date, list);
  }
  const out: BatchEntry[] = [];
  for (const date of [...byDay.keys()].sort()) {
    const entries = byDay.get(date)!.sort((a, b) => a.start.localeCompare(b.start));
    const groups = new Map<string, DraftEntry[]>();
    for (const e of entries) {
      const k = `${e.kimaiProjectId}|${e.kimaiActivityId}`;
      groups.set(k, [...(groups.get(k) ?? []), e]);
    }
    let cursor = timeToMinutes(entries[0].start);
    for (const [k, list] of groups) {
      // Groupe déjà dans Kimai : seule la description peut changer, sur l'entrée existante.
      if (list.every((e) => statusById.get(e.id) === "already_in_kimai")) {
        const description = opts.includeDetail ? detailText(list) : "";
        const record = (opts.existing ?? []).find(
          (r) => splitKimaiDate(r.begin).date === date && r.project === list[0].kimaiProjectId && r.activity === list[0].kimaiActivityId,
        );
        if (record && description && description !== (record.description ?? "")) {
          out.push({
            key: `${date}|${k}`,
            date,
            start: list[0].start,
            durationMinutes: list.reduce((s, e) => s + e.durationMinutes, 0),
            kimaiProjectId: list[0].kimaiProjectId!,
            kimaiActivityId: list[0].kimaiActivityId!,
            labels: [...new Set(list.map((e) => e.label))],
            sources: [...new Set(list.map((e) => e.source))],
            entryIds: list.map((e) => e.id),
            updateId: record.id,
            payload: {
              begin: record.begin,
              end: record.end ?? record.begin,
              project: list[0].kimaiProjectId!,
              activity: list[0].kimaiActivityId!,
              description,
              tags: AUTOFILL_TAG,
            },
          });
        }
        continue;
      }
      const durationMinutes = list.reduce((s, e) => s + e.durationMinutes, 0);
      const labels = [...new Set(list.map((e) => e.label))];
      const start = minutesToTime(cursor);
      const end = minutesToTime(Math.min(cursor + durationMinutes, 24 * 60 - 1));
      const first = list[0];
      out.push({
        key: `${date}|${k}`,
        date,
        start,
        durationMinutes,
        kimaiProjectId: first.kimaiProjectId!,
        kimaiActivityId: first.kimaiActivityId!,
        labels,
        sources: [...new Set(list.map((e) => e.source))],
        entryIds: list.map((e) => e.id),
        payload: {
          begin: `${date}T${start}:00`,
          end: `${date}T${end}:00`,
          project: first.kimaiProjectId!,
          activity: first.kimaiActivityId!,
          description: opts.includeDetail ? detailText(list) : "",
          tags: AUTOFILL_TAG,
        },
      });
      cursor += durationMinutes;
    }
  }
  return out;
}

/**
 * Description Kimai d'un groupe : « Commits » puis « Reviews » avec leurs lignes, suivis des libellés
 * sans détail GitHub (réunions, patterns) joints par « · ».
 */
function detailText(list: DraftEntry[]): string {
  const lines: DetailLine[] = [];
  for (const e of list)
    for (const l of e.details ?? [])
      if (!lines.some((x) => x.section === l.section && x.text === l.text)) lines.push(l);
  const plain = [...new Set(list.filter((e) => !e.details?.length).map((e) => e.label))];
  const parts = [detailLinesText(lines), ...(plain.length > 0 ? [plain.join(" · ")] : [])].filter(Boolean);
  return parts.join("\n").slice(0, 500);
}

/** « Commits » puis « Reviews » avec leurs lignes, pour une description Kimai. */
export function detailLinesText(lines: DetailLine[]): string {
  return (["Commits", "Reviews"] as const)
    .flatMap((section) => {
      const items = lines.filter((l) => l.section === section).map((l) => `  ${l.text}`);
      return items.length > 0 ? [section, ...items] : [];
    })
    .join("\n");
}

/**
 * Diagnostic en lecture seule : lignes fragmentées déjà dans Kimai (plusieurs entrées le même jour
 * sur le même projet + activité, ou descriptions différentes pour un même projet + activité).
 */
export function fragmentedInKimai(existing: KimaiTimesheet[]): { date: string; project: number; activity: number; count: number }[] {
  const m = new Map<string, { date: string; project: number; activity: number; count: number }>();
  for (const t of existing) {
    const { date } = splitKimaiDate(t.begin);
    const k = `${date}|${t.project}|${t.activity}`;
    const e = m.get(k) ?? { date, project: t.project, activity: t.activity, count: 0 };
    e.count++;
    m.set(k, e);
  }
  return [...m.values()].filter((e) => e.count > 1).sort((a, b) => a.date.localeCompare(b.date));
}

/** Groupes de lignes fragmentées (même jour, projet et activité), avec leurs entrées Kimai. */
export function fragmentGroups(existing: KimaiTimesheet[]): KimaiTimesheet[][] {
  const m = new Map<string, KimaiTimesheet[]>();
  for (const t of existing) {
    const k = `${splitKimaiDate(t.begin).date}|${t.project}|${t.activity}`;
    m.set(k, [...(m.get(k) ?? []), t]);
  }
  return [...m.values()].filter((g) => g.length > 1);
}

/** Entrée unique qui remplace un groupe fragmenté : de la première heure, durée totale, descriptions uniques. */
export function mergedFragment(group: KimaiTimesheet[]): NewTimesheet {
  const sorted = [...group].sort((a, b) => a.begin.localeCompare(b.begin));
  const first = sorted[0];
  const { date, start } = splitKimaiDate(first.begin);
  const totalMinutes = Math.round(sorted.reduce((s, t) => s + t.duration, 0) / 60);
  const end = minutesToTime(Math.min(timeToMinutes(start) + totalMinutes, 24 * 60 - 1));
  const descriptions = [...new Set(sorted.map((t) => t.description?.trim()).filter((d): d is string => !!d))];
  return {
    begin: `${date}T${start}:00`,
    end: `${date}T${end}:00`,
    project: first.project,
    activity: first.activity,
    description: descriptions.join("\n").slice(0, 500),
    tags: AUTOFILL_TAG,
  };
}

/**
 * Jours dont le total (déjà dans Kimai + entrées nouvelles) dépasse la cible quotidienne.
 * Une mise à jour de description ne compte pas : son temps est déjà dans Kimai.
 */
export function overDailyLimit(
  batch: BatchEntry[],
  existing: KimaiTimesheet[],
  dailyLimit: number,
): { date: string; total: number }[] {
  // Seuls les jours où le lot ajoute du temps comptent : un dépassement déjà présent dans Kimai ne bloque pas une simple mise à jour.
  const adding = batch.filter((b) => b.updateId === undefined);
  return [...new Set(adding.map((b) => b.date))]
    .map((date) => ({
      date,
      total:
        existing
          .filter((t) => splitKimaiDate(t.begin).date === date)
          .reduce((s, t) => s + Math.round((t.duration ?? 0) / 60), 0) +
        adding.filter((b) => b.date === date).reduce((s, b) => s + b.durationMinutes, 0),
    }))
    .filter((x) => x.total > dailyLimit);
}
