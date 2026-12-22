import { load, type Store } from "@tauri-apps/plugin-store";
import { DEFAULT_PATTERNS, weekdaysOnly } from "./patterns";
import type { GithubMapping, IssueOverrides } from "./allocation";
import type { EntryOverrides, SendChoices } from "./planning";
import type { CalendarOverrides, CalendarRule } from "./calendarRules";
import type { ProjectGroupFilter, Referential } from "./referential";
import { DEFAULT_SETTINGS, type ManualFill, type Pattern, type Settings } from "./types";

// Stockage local (fichier JSON dans le dossier de données de l'appli).
// À terme, les tokens passeront dans le trousseau du système.
let storePromise: Promise<Store> | null = null;
const store = () => (storePromise ??= load("kimai-autocomplete.json", { autoSave: true, defaults: {} }));

export async function loadSettings(): Promise<Settings> {
  const s = await (await store()).get<Partial<Settings>>("settings");
  return { ...DEFAULT_SETTINGS, ...s };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await (await store()).set("settings", settings);
}

export async function loadPatterns(): Promise<Pattern[]> {
  const stored = await (await store()).get<Pattern[]>("patterns");
  if (!stored) return DEFAULT_PATTERNS;
  const cleaned = weekdaysOnly(stored);
  if (cleaned.some((p, i) => p !== stored[i])) await savePatterns(cleaned);
  return cleaned;
}

export async function savePatterns(patterns: Pattern[]): Promise<void> {
  await (await store()).set("patterns", patterns);
}

export async function loadManualFills(): Promise<ManualFill[]> {
  return (await (await store()).get<ManualFill[]>("manualFills")) ?? [];
}

export async function saveManualFills(fills: ManualFill[]): Promise<void> {
  await (await store()).set("manualFills", fills);
}

export async function loadReferential(): Promise<Referential | null> {
  return (await (await store()).get<Referential>("referential")) ?? null;
}

export async function saveReferential(ref: Referential): Promise<void> {
  await (await store()).set("referential", ref);
}

export async function loadCalendarRules(): Promise<CalendarRule[]> {
  return (await (await store()).get<CalendarRule[]>("calendarRules")) ?? [];
}

export async function saveCalendarRules(rules: CalendarRule[]): Promise<void> {
  await (await store()).set("calendarRules", rules);
}

/** Réunions ignorées au cas par cas (« Ignorer cette fois »). */
export async function loadIgnoredCalendarEvents(): Promise<string[]> {
  return (await (await store()).get<string[]>("ignoredCalendarEvents")) ?? [];
}

export async function saveIgnoredCalendarEvents(ids: string[]): Promise<void> {
  await (await store()).set("ignoredCalendarEvents", ids);
}

/** Activités favorites (ids Kimai) ; null tant qu'elles n'ont pas été initialisées. */
export async function loadFavoriteActivities(): Promise<number[] | null> {
  return (await (await store()).get<number[]>("favoriteActivities")) ?? null;
}

export async function saveFavoriteActivities(ids: number[]): Promise<void> {
  await (await store()).set("favoriteActivities", ids);
}

/** Dernier filtre de groupe choisi dans le sélecteur de projet. */
export async function loadProjectGroupFilter(): Promise<ProjectGroupFilter> {
  return (await (await store()).get<ProjectGroupFilter>("projectGroupFilter")) ?? { kind: "all" };
}

export async function saveProjectGroupFilter(filter: ProjectGroupFilter): Promise<void> {
  await (await store()).set("projectGroupFilter", filter);
}

/** Journées d'absence (dates YYYY-MM-DD). */
export async function loadAbsences(): Promise<string[]> {
  return (await (await store()).get<string[]>("absences")) ?? [];
}

export async function saveAbsences(dates: string[]): Promise<void> {
  await (await store()).set("absences", dates);
}

/** Dernier client choisi dans le sélecteur de projet (null = tous). */
export async function loadProjectCustomerFilter(): Promise<number | null> {
  return (await (await store()).get<number | null>("projectCustomerFilter")) ?? null;
}

export async function saveProjectCustomerFilter(customerId: number | null): Promise<void> {
  await (await store()).set("projectCustomerFilter", customerId);
}

/** Correspondance valeur du champ « Project » GitHub → projet + activité Kimai. */
export async function loadGithubMapping(): Promise<GithubMapping> {
  return (await (await store()).get<GithubMapping>("githubMapping")) ?? {};
}

export async function saveGithubMapping(mapping: GithubMapping): Promise<void> {
  await (await store()).set("githubMapping", mapping);
}

/** Catégories de projets épinglées en tête du sélecteur (aucune par défaut). */
export const DEFAULT_PINNED_THEMES: string[] = [];

export async function loadPinnedThemes(): Promise<string[]> {
  return (await (await store()).get<string[]>("pinnedProjectThemes")) ?? DEFAULT_PINNED_THEMES;
}

export async function savePinnedThemes(themes: string[]): Promise<void> {
  await (await store()).set("pinnedProjectThemes", themes);
}

/** Issues GitHub associées directement à un projet + activité Kimai. */
export async function loadIssueOverrides(): Promise<IssueOverrides> {
  return (await (await store()).get<IssueOverrides>("githubIssueOverrides")) ?? {};
}

export async function saveIssueOverrides(o: IssueOverrides): Promise<void> {
  await (await store()).set("githubIssueOverrides", o);
}

/** Jours cochés / décochés pour l'envoi vers Kimai, par semaine (lundi ISO). Seuls les choix explicites. */
export async function loadSendChoices(): Promise<Record<string, SendChoices>> {
  return (await (await store()).get<Record<string, SendChoices>>("recapSendChoices")) ?? {};
}

export async function saveSendChoices(c: Record<string, SendChoices>): Promise<void> {
  await (await store()).set("recapSendChoices", c);
}

/** Projets / activités choisis directement dans le Planning (clé = id d'entrée). */
export async function loadEntryOverrides(): Promise<EntryOverrides> {
  return (await (await store()).get<EntryOverrides>("planningEntryOverrides")) ?? {};
}

export async function saveEntryOverrides(o: EntryOverrides): Promise<void> {
  await (await store()).set("planningEntryOverrides", o);
}

/** Dernier résultat connu des tests de connexion (affiché tout de suite au démarrage). */
export interface StoredConnection {
  state: "ok" | "error" | "unset" | "checking";
  message: string;
}
export async function loadConnections(): Promise<Record<string, StoredConnection> | null> {
  return (await (await store()).get<Record<string, StoredConnection>>("connections")) ?? null;
}

export async function saveConnections(c: Record<string, StoredConnection>): Promise<void> {
  await (await store()).set("connections", c);
}

/** Réunions affectées une par une (sans règle). Absent = aucune. */
export async function loadCalendarOverrides(): Promise<CalendarOverrides> {
  return (await (await store()).get<CalendarOverrides>("calendarOverrides")) ?? {};
}

export async function saveCalendarOverrides(o: CalendarOverrides): Promise<void> {
  await (await store()).set("calendarOverrides", o);
}

/** Sections repliables de GitHub → Correspondances (ouvertes par défaut). */
export interface GithubSections {
  projects: boolean;
  issues: boolean;
  /** « Relié par défaut » : absent = automatique (ouvert jusqu'à 5 issues). */
  byDefault?: boolean;
}
export async function loadGithubSections(): Promise<GithubSections | null> {
  return (await (await store()).get<GithubSections>("githubSections")) ?? null;
}

export async function saveGithubSections(s: GithubSections): Promise<void> {
  await (await store()).set("githubSections", s);
}
