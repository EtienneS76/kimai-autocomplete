import type { GhSignalKind } from "./github";

export const KIND_ORDER: GhSignalKind[] = ["commit", "pr_opened", "pr_merged", "review", "comment"];
export const KIND_LABEL: Record<GhSignalKind, [string, string]> = {
  commit: ["commit", "commits"],
  pr_opened: ["PR ouverte", "PR ouvertes"],
  pr_merged: ["PR mergée", "PR mergées"],
  review: ["review", "reviews"],
  comment: ["commentaire", "commentaires"],
};

/** Total des contributions (commits + PR ouvertes + PR mergées + reviews + commentaires). */
export function contributionCount(kinds: Map<GhSignalKind, number>): number {
  let n = 0;
  for (const v of kinds.values()) n += v;
  return n;
}

/** « 1 contribution », « 5 contributions ». */
export function contributionsLabel(n: number): string {
  return `${n} ${n > 1 ? "contributions" : "contribution"}`;
}

/** Détail par type, dans un ordre stable : « 3 commits », « 1 PR ouverte »… */
export function contributionDetail(kinds: Map<GhSignalKind, number>): { kind: GhSignalKind; text: string }[] {
  return KIND_ORDER.filter((k) => (kinds.get(k) ?? 0) > 0).map((k) => {
    const n = kinds.get(k)!;
    return { kind: k, text: `${n} ${KIND_LABEL[k][n > 1 ? 1 : 0]}` };
  });
}

/** Où mène un clic sur une issue du Rapport, dans l'onglet Correspondances. */
export type MappingTarget =
  | { kind: "project"; project: string }
  | { kind: "issue"; ref: string; section: "issues" | "byDefault" };

export function mappingTarget(opts: {
  ref: string;
  /** Valeur « Project » de l'issue sur le board GitHub, si elle en a une. */
  githubProject: string | null;
  /** L'issue a une affectation propre (projet Kimai choisi directement). */
  ownAssignment: boolean;
  /** Un projet par défaut complet est défini (Préférences). */
  hasDefault: boolean;
}): MappingTarget {
  if (opts.githubProject) return { kind: "project", project: opts.githubProject };
  return { kind: "issue", ref: opts.ref, section: !opts.ownAssignment && opts.hasDefault ? "byDefault" : "issues" };
}

/** Libellé court d'un lien GitHub de contribution : « PR #123 », « Commit a1b2c3d »… */
export function signalLinkLabel(url: string): string {
  const m = /github\.com\/([^/]+\/[^/]+)\/(pull|issues|commit)\/([^/#?]+)(\/commits)?(?:[/?#](.*))?/.exec(url);
  if (!m) return url.replace(/^https?:\/\//, "");
  const [, repo, type, id, commits, rest] = m;
  const short = repo.split("/")[1];
  if (type === "commit") return `Commit ${id.slice(0, 7)} · ${short}`;
  if (type === "pull" && commits) return `Commits de la PR #${id} · ${short}`;
  if (type === "pull" && rest?.startsWith("files")) return `Fichiers de la PR #${id} · ${short}`;
  if (type === "pull" && rest?.includes("pullrequestreview")) return `Review de la PR #${id} · ${short}`;
  if (type === "pull") return `PR #${id} · ${short}`;
  if (rest?.includes("issuecomment")) return `Commentaire sur #${id} · ${short}`;
  return `#${id} · ${short}`;
}

export type ContributionGroupKey = "pr" | "commit" | "review" | "comment";
export const GROUP_TITLE: Record<ContributionGroupKey, string> = {
  pr: "Pull requests",
  commit: "Commits",
  review: "Reviews",
  comment: "Commentaires",
};
const GROUP_OF: Record<GhSignalKind, ContributionGroupKey> = {
  pr_opened: "pr",
  pr_merged: "pr",
  commit: "commit",
  review: "review",
  comment: "comment",
};

/** Contributions regroupées par type (PR, commits, reviews, commentaires), chacune triée par heure. */
export function groupContributions<T extends { kind: GhSignalKind; date: string; at?: string }>(
  signals: T[],
): { key: ContributionGroupKey; title: string; items: T[] }[] {
  const order: ContributionGroupKey[] = ["pr", "commit", "review", "comment"];
  return order
    .map((key) => ({
      key,
      title: GROUP_TITLE[key],
      items: signals
        .filter((s) => GROUP_OF[s.kind] === key)
        .sort((a, b) => (a.at ?? a.date).localeCompare(b.at ?? b.date)),
    }))
    .filter((g) => g.items.length > 0);
}
