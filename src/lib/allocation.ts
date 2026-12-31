import { minutesToTime, timeToMinutes } from "./dates";
import { SIGNAL_WEIGHT, type GhIssue, type GhSignal } from "./github";
import { normalizeText, projectGroup, type Referential } from "./referential";
import type { DetailLine, DraftEntry } from "./types";

/** Créneau déjà occupé (entrée Kimai, pattern, réunion, absence…). */
export interface Busy {
  date: string;
  start: string;
  durationMinutes: number;
}

/** Valeur du champ « Project » GitHub → projet + activité Kimai. */
export interface GithubMappingEntry {
  kimaiProjectId?: number;
  kimaiActivityId?: number;
}
export type GithubMapping = Record<string, GithubMappingEntry>;

export const WORK_START = 9 * 60;
export const WORK_END = 18 * 60 + 30;
export const QUARTER = 15;
const UNSORTED = "\u0000à trier";

/** Un paquet de temps à placer : une valeur « Project » (ou « À trier ») et ses issues principales. */
export interface Bucket {
  project: string | null;
  weight: number;
  /** Libellés d'issues, du plus actif au moins actif. */
  labels: string[];
  /** Lignes de détail (commits / reviews) des signaux du paquet, pour la description Kimai. */
  lines: DetailLine[];
}

/** Paquets du jour : prorata des signaux, sinon issues « In progress » à parts égales, sinon « À trier ». */
export function dayBuckets(date: string, signals: GhSignal[], issues: GhIssue[]): Bucket[] {
  const day = signals.filter((s) => s.date === date);
  const byProject = new Map<string, { weight: number; labels: Map<string, number>; lines: DetailLine[] }>();
  const add = (project: string | null, weight: number, label: string, line?: DetailLine) => {
    const key = project ?? UNSORTED;
    const b = byProject.get(key) ?? { weight: 0, labels: new Map<string, number>(), lines: [] as DetailLine[] };
    b.weight += weight;
    b.labels.set(label, (b.labels.get(label) ?? 0) + weight);
    if (line && !b.lines.some((l) => l.section === line.section && l.text === line.text)) b.lines.push(line);
    byProject.set(key, b);
  };
  if (day.length) {
    for (const s of day) {
      const section: DetailLine["section"] = s.kind === "review" || s.kind === "comment" ? "Reviews" : "Commits";
      add(s.project, SIGNAL_WEIGHT[s.kind], s.label, { section, text: s.label });
    }
  } else {
    for (const i of issues.filter((i) => isInProgress(i.status))) add(i.project, 1, `#${i.number} ${i.title}`);
  }
  if (byProject.size === 0) return [{ project: null, weight: 1, labels: [], lines: [] }];
  return [...byProject]
    .map(([key, b]) => ({
      project: key === UNSORTED ? null : key,
      weight: b.weight,
      labels: [...b.labels].sort((x, y) => y[1] - x[1]).map(([l]) => l),
      lines: b.lines,
    }))
    .sort((a, b) => b.weight - a.weight || String(a.project).localeCompare(String(b.project)));
}

/** « 🔥 In progress », « In Progress », « En cours »… */
export function isInProgress(status: string | null): boolean {
  const s = normalizeText(status ?? "").replace(/[^a-z ]/g, " ");
  return /\bin ?progress\b|\ben cours\b|\bdoing\b/.test(s);
}

/**
 * Répartit `minutes` entre les paquets au prorata de leur poids, par quarts d'heure
 * (méthode du plus fort reste). Le reliquat de moins de 15 min va au paquet le plus lourd,
 * pour que le total soit exactement `minutes`.
 */
export function splitMinutes(minutes: number, weights: number[]): number[] {
  if (minutes <= 0 || weights.length === 0) return weights.map(() => 0);
  const quarters = Math.floor(minutes / QUARTER);
  const total = weights.reduce((a, b) => a + b, 0) || weights.length;
  const exact = weights.map((w) => ((total === weights.length && w === 0 ? 1 : w) / total) * quarters);
  const out = exact.map(Math.floor);
  let left = quarters - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || weights[b.i] - weights[a.i] || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  const result = out.map((q) => q * QUARTER);
  const heaviest = weights.indexOf(Math.max(...weights));
  result[heaviest] += minutes - quarters * QUARTER;
  return result;
}

/** Intervalles libres [début, fin[ en minutes, entre 09:00 et 18:30, hors créneaux occupés. */
export function freeSlots(date: string, busy: Busy[], from = WORK_START, to = WORK_END): [number, number][] {
  const taken = busy
    .filter((b) => b.date === date && b.durationMinutes > 0)
    .map((b) => [timeToMinutes(b.start), timeToMinutes(b.start) + b.durationMinutes] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const slots: [number, number][] = [];
  let cursor = from;
  for (const [s, e] of taken) {
    if (s > cursor) slots.push([cursor, Math.min(s, to)]);
    cursor = Math.max(cursor, e);
    if (cursor >= to) break;
  }
  if (cursor < to) slots.push([cursor, to]);
  return slots.filter(([s, e]) => e > s);
}

const shortLabel = (b: Bucket) =>
  b.labels.length === 0
    ? "GitHub : à définir"
    : b.labels.length === 1
      ? b.labels[0]
      : `${b.labels
          .slice(0, 3)
          .map((l) => l.split(" ")[0])
          .join(", ")}${b.labels.length > 3 ? "…" : ""} · ${b.labels[0].split(" ").slice(1).join(" ")}`;

/** Association directe d'une issue (« owner/repo#123 ») à un projet + activité Kimai. */
export type IssueOverrides = Record<string, GithubMappingEntry>;

/** Clé de paquet interne pour une issue associée directement. */
export const overrideKey = (ref: string) => `\u0001${ref}`;
export const isOverrideKey = (k: string | null) => !!k && k.startsWith("\u0001");

export interface AllocationInput {
  /** Jours ouvrés non absents de la semaine (YYYY-MM-DD). */
  days: string[];
  targetMinutes: number;
  /** Tout ce qui occupe déjà la journée : entrées Kimai, patterns, réunions, absences. */
  busy: Busy[];
  signals: GhSignal[];
  issues: GhIssue[];
  mapping: GithubMapping;
  /** Issues associées directement (prioritaires sur la valeur « Project »). */
  issueOverrides?: IssueOverrides;
  /** Aujourd'hui (YYYY-MM-DD) : les jours suivants ne reçoivent aucune répartition. */
  today?: string;
  /** Projet + activité Kimai pour les issues sans projet GitHub (Préférences → Projet par défaut). */
  defaultAssignment?: GithubMappingEntry;
}

export interface AllocatedBucket extends Bucket {
  minutes: number;
  kimaiProjectId?: number;
  kimaiActivityId?: number;
}

export interface AllocatedDay {
  date: string;
  /** Temps restant à répartir (cible − occupé), 0 si la journée est pleine. */
  remaining: number;
  /** Vrai si aucun signal ce jour-là (issues « In progress » ou « À trier »). */
  noSignal: boolean;
  /** Jour à venir : rien n'est proposé. */
  future?: boolean;
  buckets: AllocatedBucket[];
  /** Lignes de détail GitHub du jour (même si le temps restant est nul), pour les compléments. */
  lines: DetailLine[];
}

/** Applique les associations directes : le signal ou l'issue passe dans un paquet à part. */
/** Clé de paquet interne du projet par défaut (issues sans projet GitHub). */
export const DEFAULT_KEY = "\u0002défaut";

/** Clé lisible d'un paquet, utilisée dans les ids d'entrées GitHub (« API », « issue:o/r#1 », « defaut », « a-definir »). */
export const bucketIdKey = (project: string | null) =>
  (project ?? "a-definir").replace("\u0001", "issue:").replace(DEFAULT_KEY, "defaut");

function withOverrides(input: AllocationInput): AllocationInput {
  const o = input.issueOverrides ?? {};
  const def = input.defaultAssignment;
  const hasDefault = def?.kimaiProjectId !== undefined && def?.kimaiActivityId !== undefined;
  if (!Object.keys(o).length && !hasDefault) return input;
  const mapping = { ...input.mapping };
  /** Une affectation propre compte dès qu'un projet est choisi ; vide, l'issue hérite du défaut. */
  const own = (ref: string) => o[ref]?.kimaiProjectId !== undefined;
  for (const [ref, m] of Object.entries(o)) if (own(ref)) mapping[overrideKey(ref)] = m;
  if (hasDefault) mapping[DEFAULT_KEY] = def!;
  // Priorité : issue reliée directement > projet GitHub relié à Kimai > projet par défaut (sans projet GitHub, ou projet GitHub non relié).
  const route = (ref: string, project: string | null) =>
    own(ref)
      ? overrideKey(ref)
      : hasDefault && (project === null || mapping[project]?.kimaiProjectId === undefined)
        ? DEFAULT_KEY
        : project;
  return {
    ...input,
    mapping,
    signals: input.signals.map((s) => ({ ...s, project: route(s.ref, s.project) })),
    issues: input.issues.map((i) => ({ ...i, project: route(i.key, i.project) })),
  };
}

/**
 * Pour chaque jour : temps restant = cible − occupé, réparti entre les valeurs « Project »
 * au prorata des signaux (voir dayBuckets), puis placé dans les créneaux libres de 09:00 à 18:30
 * sans chevauchement (au-delà de 18:30 seulement si la journée est pleine).
 */
export function allocateGithub(input: AllocationInput): DraftEntry[] {
  return allocateGithubDetailed(input).drafts;
}

/** Lignes de détail (commits / reviews) de tous les signaux d'un jour, dédoublonnées. */
function linesOf(input: { signals: GhSignal[]; issues: GhIssue[] }, date: string): DetailLine[] {
  const lines: DetailLine[] = [];
  for (const b of dayBuckets(date, input.signals, input.issues))
    for (const l of b.lines)
      if (!lines.some((x) => x.section === l.section && x.text === l.text)) lines.push(l);
  return lines;
}

/** Comme allocateGithub, avec en plus le détail par jour et par paquet (pour le rapport). */
export function allocateGithubDetailed(raw: AllocationInput): { drafts: DraftEntry[]; days: AllocatedDay[] } {
  const input = withOverrides(raw);
  const out: DraftEntry[] = [];
  const days: AllocatedDay[] = [];
  for (const date of input.days) {
    // Temps occupé = union des créneaux (un pattern et une réunion qui se chevauchent comptent une fois).
    const used = 24 * 60 - freeSlots(date, input.busy, 0, 24 * 60).reduce((t, [a, b]) => t + b - a, 0);
    const remaining = input.targetMinutes - used;
    const noSignal = !input.signals.some((s) => s.date === date);
    if (input.today && date > input.today) {
      days.push({ date, remaining: 0, noSignal, future: true, buckets: [], lines: [] });
      continue;
    }
    if (remaining < QUARTER) {
      days.push({ date, remaining: 0, noSignal, buckets: [], lines: linesOf(input, date) });
      continue;
    }
    const buckets = dayBuckets(date, input.signals, input.issues);
    const minutes = splitMinutes(remaining, buckets.map((b) => b.weight));
    days.push({
      date,
      remaining,
      noSignal,
      lines: linesOf(input, date),
      buckets: buckets.map((b, i) => {
        const m = b.project !== null ? input.mapping[b.project] : undefined;
        return { ...b, minutes: minutes[i], kimaiProjectId: m?.kimaiProjectId, kimaiActivityId: m?.kimaiActivityId };
      }),
    });
    let slots = freeSlots(date, input.busy);
    const capacity = slots.reduce((s, [a, b]) => s + b - a, 0);
    if (capacity < remaining) slots = [...slots, ...freeSlots(date, input.busy, WORK_END, 24 * 60)];

    buckets.forEach((b, bi) => {
      let need = minutes[bi];
      let part = 0;
      while (need > 0 && slots.length) {
        const [s, e] = slots[0];
        const take = Math.min(need, e - s);
        const map = b.project !== null ? input.mapping[b.project] : undefined;
        out.push({
          id: `github:${date}:${bucketIdKey(b.project)}:${part++}`,
          date,
          start: minutesToTime(s),
          durationMinutes: take,
          label: shortLabel(b),
          source: "github",
          kimaiProjectId: map?.kimaiProjectId,
          kimaiActivityId: map?.kimaiActivityId,
          details: b.lines.length > 0 ? b.lines : undefined,
        });
        need -= take;
        if (s + take >= e) slots = slots.slice(1);
        else slots = [[s + take, e], ...slots.slice(1)];
      }
    });
  }
  return { drafts: out, days };
}

/** Nom de projet Kimai sans le préfixe [XXX] ni la ponctuation de tête. */
const stripGroup = (name: string) => {
  const g = projectGroup(name);
  return normalizeText(g ? name.replace(/^\s*\[[^\]]+\]/, "") : name).replace(/^[\s\-–:]+/, "");
};

/**
 * Projet Kimai le plus probable pour une valeur « Project » GitHub : nom (sans préfixe [XXX])
 * contenant la valeur, ou l'inverse ; le nom le plus court l'emporte.
 */
export function guessKimaiProject(ref: Referential, value: string): number | undefined {
  const v = normalizeText(value);
  if (!v) return undefined;
  const candidates = ref.projects
    .map((p) => ({ id: p.id, name: stripGroup(p.name) }))
    .filter((p) => p.name.includes(v) || (p.name.length >= 3 && v.includes(p.name)));
  candidates.sort((a, b) => a.name.length - b.name.length);
  return candidates[0]?.id;
}

/** Pré-remplit la correspondance des valeurs inconnues ; activité par défaut : « Développement ». */
export function prefillMapping(
  mapping: GithubMapping,
  values: string[],
  ref: Referential,
  favoriteActivityIds: number[],
): GithubMapping {
  const dev =
    ref.activities.find((a) => favoriteActivityIds.includes(a.id) && normalizeText(a.name).startsWith("developpement")) ??
    ref.activities.find((a) => normalizeText(a.name).startsWith("developpement"));
  const next = { ...mapping };
  for (const v of values) {
    if (next[v]) continue;
    const projectId = guessKimaiProject(ref, v);
    if (projectId === undefined) continue;
    next[v] = { kimaiProjectId: projectId, kimaiActivityId: dev?.id };
  }
  return next;
}
