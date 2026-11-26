import type { GithubSections } from "./storage";

export type SectionKey = keyof GithubSections;

/** Ouverture par défaut des sections de GitHub › Correspondances (sans choix mémorisé). */
const DEFAULT_OPEN: Record<SectionKey, boolean> = { projects: true, issues: true, byDefault: false };

/** Section ouverte ? Le choix mémorisé prime ; sinon la valeur par défaut (« Relié par défaut » replié). */
export function sectionOpen(s: Partial<GithubSections> | null | undefined, key: SectionKey): boolean {
  return s?.[key] ?? DEFAULT_OPEN[key];
}

/** Nouvel état après un clic sur l'en-tête d'une section (à mémoriser tel quel). */
export function toggledSection(s: GithubSections, key: SectionKey): GithubSections {
  return { ...s, [key]: !sectionOpen(s, key) };
}
