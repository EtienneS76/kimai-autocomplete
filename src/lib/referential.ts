import type { KimaiActivity, KimaiCustomer, KimaiProject } from "./kimai";

/** Copie locale des clients, projets et activités Kimai. */
export interface Referential {
  customers: KimaiCustomer[];
  projects: KimaiProject[];
  activities: KimaiActivity[];
  syncedAt: string;
}

export function projectLabel(ref: Referential, projectId: number | undefined): string {
  const p = ref.projects.find((x) => x.id === projectId);
  if (!p) return "";
  const c = ref.customers.find((x) => x.id === p.customer);
  return c ? `${c.name} › ${p.name}` : p.name;
}

export function activityLabel(ref: Referential, activityId: number | undefined): string {
  return ref.activities.find((a) => a.id === activityId)?.name ?? "";
}

/** Activités sélectionnables pour un projet : celles du projet, puis les globales si le projet les accepte. */
export function activitiesForProject(ref: Referential, projectId: number | undefined): KimaiActivity[] {
  if (projectId === undefined) return [];
  const project = ref.projects.find((p) => p.id === projectId);
  const own = ref.activities.filter((a) => a.project === projectId);
  const globals =
    project?.globalActivities === false ? [] : ref.activities.filter((a) => a.project === null);
  return [...own, ...globals];
}

/** Projets triés par client puis par nom, pour les listes déroulantes. */
export function sortedProjects(ref: Referential): { id: number; label: string }[] {
  return ref.projects
    .map((p) => ({ id: p.id, label: projectLabel(ref, p.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

/** Préfixe entre crochets d'un nom de projet Kimai, ex. « [RH] Paie » → « RH » ; null sinon. */
export function projectGroup(name: string): string | null {
  const m = /^\s*\[([^\]]+)\]/.exec(name);
  return m ? m[1].trim() || null : null;
}

/** Minuscules sans accents, pour comparer et chercher. */
export function normalizeText(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

/** Tous les mots de la recherche doivent apparaître dans le texte (casse et accents ignorés). */
export function matchesQuery(text: string, query: string): boolean {
  const hay = normalizeText(text);
  return normalizeText(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Filtre de groupe des projets : tous, un préfixe, ou les projets sans préfixe. */
export type ProjectGroupFilter = { kind: "all" } | { kind: "none" } | { kind: "group"; group: string };

export interface ProjectOption {
  id: number;
  name: string;
  customerId: number;
  customer: string;
  group: string | null;
  /** Catégorie d'affichage (voir projectTheme). */
  theme: string;
  detail: string;
}

export function projectOptions(ref: Referential): ProjectOption[] {
  return ref.projects
    .map((p) => ({
      id: p.id,
      name: p.name,
      customerId: p.customer,
      customer: ref.customers.find((c) => c.id === p.customer)?.name ?? "",
      group: projectGroup(p.name),
      ...(({ theme, detail }) => ({ theme, detail }))(projectTheme(p.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Préfixes trouvés (triés), avec le nombre de projets, et le nombre de projets sans préfixe. */
export function projectGroups(options: ProjectOption[]): {
  groups: { group: string; count: number }[];
  ungrouped: number;
} {
  const counts = new Map<string, number>();
  let ungrouped = 0;
  for (const o of options) {
    if (o.group) counts.set(o.group, (counts.get(o.group) ?? 0) + 1);
    else ungrouped++;
  }
  const groups = [...counts]
    .map(([group, count]) => ({ group, count }))
    .sort((a, b) => a.group.localeCompare(b.group, "fr"));
  return { groups, ungrouped };
}

/** Clients Kimai présents dans les projets (triés), avec le nombre de projets. */
export function projectCustomers(options: ProjectOption[]): { id: number; name: string; count: number }[] {
  const byId = new Map<number, { id: number; name: string; count: number }>();
  for (const o of options) {
    const c = byId.get(o.customerId) ?? { id: o.customerId, name: o.customer || "(sans client)", count: 0 };
    c.count++;
    byId.set(o.customerId, c);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Projets d'un client (null = tous les clients). */
export function projectsOfCustomer(options: ProjectOption[], customerId: number | null): ProjectOption[] {
  return customerId === null ? options : options.filter((o) => o.customerId === customerId);
}

/** Recherche (nom de projet + client), filtre de client et filtre de groupe, combinés. */
export function filterProjects(
  options: ProjectOption[],
  query: string,
  filter: ProjectGroupFilter,
  customerId: number | null = null,
): ProjectOption[] {
  return projectsOfCustomer(options, customerId).filter((o) => {
    if (filter.kind === "none" && o.group !== null) return false;
    if (filter.kind === "group" && o.group !== filter.group) return false;
    return matchesQuery(`${o.name} ${o.customer}`, query);
  });
}

/** Débuts de nom des activités favorites par défaut (comparés sans casse ni accents). */
export const DEFAULT_FAVORITE_PREFIXES = ["Développement", "Conception", "Rituel"];

export function defaultFavoriteActivityIds(activities: KimaiActivity[]): number[] {
  const prefixes = DEFAULT_FAVORITE_PREFIXES.map(normalizeText);
  return activities
    .filter((a) => prefixes.some((p) => normalizeText(a.name).startsWith(p)))
    .map((a) => a.id);
}

/** Activités compatibles réparties en favoris / autres, filtrées par la recherche et triées. */
export function splitActivities(
  activities: KimaiActivity[],
  favoriteIds: readonly number[],
  query: string,
): { favorites: KimaiActivity[]; others: KimaiActivity[] } {
  const fav = new Set(favoriteIds);
  const sorted = activities
    .filter((a) => matchesQuery(a.name, query))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return {
    favorites: sorted.filter((a) => fav.has(a.id)),
    others: sorted.filter((a) => !fav.has(a.id)),
  };
}

/**
 * Plages [début, fin[ du texte qui correspondent aux mots de la recherche,
 * en ignorant la casse et les accents (« conges » surligne « Congés »).
 */
export function highlightRanges(text: string, query: string): [number, number][] {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // Texte normalisé caractère par caractère, avec l'index d'origine de chaque caractère.
  let norm = "";
  const origin: number[] = [];
  [...text].forEach((ch, i) => {
    const offset = [...text].slice(0, i).join("").length;
    const n = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (const c of n) {
      norm += c;
      origin.push(offset);
    }
  });
  const marks: boolean[] = new Array(text.length).fill(false);
  for (const w of words) {
    let from = 0;
    for (let at = norm.indexOf(w, from); at !== -1; at = norm.indexOf(w, from)) {
      const start = origin[at];
      const endIdx = at + w.length - 1;
      const lastChar = [...text.slice(origin[endIdx])][0] ?? "";
      const end = origin[endIdx] + lastChar.length;
      for (let i = start; i < end; i++) marks[i] = true;
      from = at + w.length;
    }
  }
  const ranges: [number, number][] = [];
  marks.forEach((m, i) => {
    if (!m) return;
    const last = ranges[ranges.length - 1];
    if (last && last[1] === i) last[1] = i + 1;
    else ranges.push([i, i + 1]);
  });
  return ranges;
}

/**
 * Découpe un nom de projet pour l'affichage : sans le préfixe [XXX],
 * puis la partie avant « : » (principale) et celle d'après (secondaire).
 * « [FY27] - Modélisation : nouvelle DSN » → { main: "Modélisation", secondary: "nouvelle DSN" }.
 */
export function splitProjectName(name: string): { main: string; secondary?: string } {
  const bare = name.replace(/^\s*\[[^\]]+\]\s*[-–:]?\s*/, "").trim() || name.trim();
  const i = bare.indexOf(" : ") >= 0 ? bare.indexOf(" : ") : bare.indexOf(": ");
  if (i <= 0) return { main: bare };
  const sep = bare.slice(i).match(/^\s*:\s*/)![0];
  return { main: bare.slice(0, i).trim(), secondary: bare.slice(i + sep.length).trim() || undefined };
}

/** « Conception (Architecture, refinement,...) » → { main: "Conception", secondary: "Architecture, refinement,..." }. */
export function splitActivityName(name: string): { main: string; secondary?: string } {
  const m = /^(.+?)\s*\((.+)\)\s*$/.exec(name);
  return m ? { main: m[1].trim(), secondary: m[2].trim() } : { main: name };
}

/** Catégorie des projets sans thème « Xxx : … ». */
export const OTHER_THEME = "Autres";

/**
 * Thème d'un nom de projet Kimai : la partie après le préfixe [XXX] et avant « : ».
 * « [FY27] - RH : Accueil » → { prefix: "FY27", theme: "RH", detail: "Accueil" }.
 * Sans « : », le projet va dans « Autres » et son nom entier sert de détail.
 */
export function projectTheme(name: string): { prefix: string | null; theme: string; detail: string } {
  const prefix = projectGroup(name);
  const bare = name.replace(/^\s*\[[^\]]+\]\s*[-–]?\s*/, "").trim() || name.trim();
  const m = /^(.+?)\s*:\s*(.+)$/.exec(bare);
  if (!m) return { prefix, theme: OTHER_THEME, detail: bare };
  return { prefix, theme: m[1].trim(), detail: m[2].trim() };
}

/**
 * Ordre des catégories : épinglées (dans l'ordre d'épinglage), puis celles qui contiennent un projet
 * déjà utilisé, puis les autres par ordre alphabétique ; « Autres » toujours en dernier.
 */
export function orderThemes(themes: string[], pinned: readonly string[], used: ReadonlySet<string>): string[] {
  const key = (t: string) => normalizeText(t);
  const pinnedKeys = pinned.map(key);
  const rank = (t: string) =>
    key(t) === key(OTHER_THEME) ? 3 : pinnedKeys.includes(key(t)) ? 0 : used.has(key(t)) ? 1 : 2;
  return [...new Set(themes)].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (rank(a) === 0 ? pinnedKeys.indexOf(key(a)) - pinnedKeys.indexOf(key(b)) : 0) ||
      a.localeCompare(b, "fr"),
  );
}
