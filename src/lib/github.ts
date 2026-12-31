import { fetch } from "@tauri-apps/plugin-http";

const GRAPHQL_URL = "https://api.github.com/graphql";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export interface GitHubViewer {
  login: string;
  organizations: string[];
}

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : typeof e === "string" ? e : JSON.stringify(e);

/** Client minimal de l'API GraphQL GitHub (lecture seule). */
export class GitHubClient {
  constructor(private readonly token: string) {}

  async query<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token.trim()}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query, variables }),
      });
    } catch (e) {
      throw new GitHubError(`Impossible de joindre GitHub : ${errorText(e)}`);
    }
    const text = await res.text().catch(() => "");
    if (res.status === 401) throw new GitHubError("Token GitHub refusé (401) : vérifie-le ou recrée-le.", 401);
    if (!res.ok) {
      const sso = res.headers.get("x-github-sso");
      throw new GitHubError(
        sso
          ? "L'organisation demande d'autoriser ce token pour le SSO (GitHub → Settings → Tokens → Configure SSO)."
          : `GitHub a répondu HTTP ${res.status} : ${text.replace(/\s+/g, " ").slice(0, 200)}`,
        res.status,
      );
    }
    const json = JSON.parse(text) as { data?: T; errors?: { message: string }[] };
    if (json.errors?.length && !json.data) {
      throw new GitHubError(`GitHub : ${json.errors.map((e) => e.message).join(" ; ")}`);
    }
    return json.data as T;
  }

  /**
   * Vérifie le token : login, puis organisations si le token a le scope read:org
   * (sans ce scope, la liste des organisations est simplement omise).
   */
  async viewer(): Promise<GitHubViewer> {
    const { viewer } = await this.query<{ viewer: { login: string } }>(`query { viewer { login } }`);
    const organizations = await this.query<{ viewer: { organizations: { nodes: { login: string }[] } } }>(
      `query { viewer { organizations(first: 20) { nodes { login } } } }`,
    )
      .then((d) => d.viewer.organizations.nodes.map((o) => o.login))
      .catch(() => []);
    return { login: viewer.login, organizations };
  }
}

export function githubFromSettings(settings: { githubToken?: string }): GitHubClient | null {
  return settings.githubToken?.trim() ? new GitHubClient(settings.githubToken) : null;
}

// ————————————————————————————————————————————————————————————————
// Collecte de la semaine (lecture seule)
// ————————————————————————————————————————————————————————————————

/** Champ personnalisé du board qui désigne le projet Kimai. */
export const PROJECT_FIELD = "Project";

export interface GhIssue {
  /** « owner/repo#123 ». */
  key: string;
  number: number;
  title: string;
  repo: string;
  /** Board GitHub Project v2 retenu (celui qui porte une valeur « Project », sinon le premier). */
  board: string | null;
  /** Valeur du champ « Project » (ex. « API »), null si vide. */
  project: string | null;
  status: string | null;
}

export type GhSignalKind = "commit" | "pr_opened" | "pr_merged" | "review" | "comment";

/** Trace d'activité datée (jour local), rattachée si possible à une issue ou à un board. */
export interface GhSignal {
  date: string;
  kind: GhSignalKind;
  /** Valeur « Project » (issue liée, ou la PR elle-même dans le board). */
  project: string | null;
  /** Issue liée (« owner/repo#123 ») ou la PR elle-même à défaut. */
  ref: string;
  /** Libellé court : « #123 titre ». */
  label: string;
  /** Lien GitHub du signal : la PR, le commit, la review ou le commentaire (à défaut la PR / l'issue). */
  url?: string;
  /** Horodatage ISO précis (affiché dans le détail des contributions). */
  at?: string;
  /** Intitulé précis : titre de la PR, message du commit… */
  detail?: string;
  /** Numéro de PR ou SHA court du commit. */
  short?: string;
  /** État : « mergée », « approuvée », « changements demandés »… */
  state?: string;
}

export interface GithubWeek {
  login: string;
  /** Issues ouvertes assignées + issues liées à l'activité de la semaine. */
  issues: GhIssue[];
  signals: GhSignal[];
}

/** Poids de chaque type de signal dans la répartition. */
export const SIGNAL_WEIGHT: Record<GhSignalKind, number> = {
  commit: 1,
  pr_opened: 2,
  pr_merged: 1,
  review: 1,
  comment: 0.5,
};

// Fragments GraphQL
const PROJECT_ITEMS = `projectItems(first: 10) { nodes {
  project { title }
  field: fieldValueByName(name: "${PROJECT_FIELD}") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
  status: fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }
} }`;
const ISSUE_FIELDS = `number title repository { nameWithOwner } ${PROJECT_ITEMS}`;

interface RawProjectItems {
  nodes: { project: { title: string }; field: { name?: string } | null; status: { name?: string } | null }[];
}
interface RawIssue {
  number: number;
  title: string;
  repository: { nameWithOwner: string };
  projectItems?: RawProjectItems;
}
export interface RawPullRequest extends RawIssue {
  createdAt: string;
  mergedAt: string | null;
  author?: { login: string } | null;
  closingIssuesReferences?: { nodes: RawIssue[] };
  commits?: {
    nodes: {
      commit: {
        authoredDate: string;
        author?: { user?: { login: string } | null } | null;
        url?: string;
        messageHeadline?: string;
        messageBody?: string;
        abbreviatedOid?: string;
      };
    }[];
  };
  reviews?: { nodes: { submittedAt: string | null; author?: { login: string } | null; url?: string; state?: string }[] };
}
export interface RawCommentedIssue extends RawIssue {
  comments?: { nodes: { createdAt: string; author?: { login: string } | null; url?: string; bodyText?: string }[] };
}

const REVIEW_STATE: Record<string, string> = {
  APPROVED: "approuvée",
  CHANGES_REQUESTED: "changements demandés",
  COMMENTED: "commentée",
  DISMISSED: "rejetée",
};

const pad = (n: number) => String(n).padStart(2, "0");
/** Date locale YYYY-MM-DD d'un horodatage ISO. */
export function localDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function toIssue(raw: RawIssue): GhIssue {
  const items = raw.projectItems?.nodes ?? [];
  const withValue = items.find((i) => i.field?.name);
  const item = withValue ?? items[0];
  return {
    key: `${raw.repository.nameWithOwner}#${raw.number}`,
    number: raw.number,
    title: raw.title,
    repo: raw.repository.nameWithOwner,
    board: item?.project.title ?? null,
    project: withValue?.field?.name ?? null,
    status: item?.status?.name ?? null,
  };
}

const label = (i: { number: number; title: string }) => `#${i.number} ${i.title}`;

/** https://github.com/owner/repo/issues/123 (ou /pull/123). */
export const githubUrl = (repo: string, kind: "issues" | "pull", n: number) => `https://github.com/${repo}/${kind}/${n}`;

/** Lien d'une issue à partir de sa clé « owner/repo#123 » (GitHub redirige vers la PR si c'en est une). */
export const issueUrlFromRef = (ref: string) => {
  const i = ref.lastIndexOf("#");
  return githubUrl(ref.slice(0, i), "issues", Number(ref.slice(i + 1)));
};

/** Numéros d'issue cités dans un titre de PR (« Fix 10839 : … », « #123 »). */
export function referencedNumbers(title: string): number[] {
  // « #12 » quelle que soit sa longueur ; un nombre nu seulement à partir de 3 chiffres.
  return [...title.matchAll(/#(\d+)\b|\b(\d{3,6})\b/g)].map((m) => Number(m[1] ?? m[2]));
}

/** Vrai si une ligne « Co-authored-by: … <login@…> » ou « <id+login@users.noreply.github.com> » cite le login (minuscules). */
export function coAuthoredByMe(message: string | undefined, login: string): boolean {
  return (message ?? "").split("\n").some((line) => {
    const email = /^co-authored-by:.*<([^>]+)>/i.exec(line)?.[1];
    if (!email) return false;
    const local = email.split("@")[0].toLowerCase();
    return local === login || local.endsWith(`+${login}`);
  });
}

/**
 * Transforme PR, reviews et commentaires en signaux datés de la semaine.
 * Rattachement : issue fermée par la PR (closes #…), sinon la PR elle-même si elle est dans un board,
 * sinon une issue connue citée dans le titre, sinon la PR seule (projet inconnu → « À trier »).
 */
export function buildSignals(input: {
  login: string;
  weekDates: readonly string[];
  issues: GhIssue[];
  authoredPrs: RawPullRequest[];
  reviewedPrs: RawPullRequest[];
  commentedIssues: RawCommentedIssue[];
}): GhSignal[] {
  const inWeek = (iso: string | null | undefined) => !!iso && input.weekDates.includes(localDate(iso));
  const byKey = new Map(input.issues.map((i) => [i.key, i]));
  const me = input.login.toLowerCase();
  const isMe = (a?: { login: string } | null) => a?.login?.toLowerCase() === me;

  const targetOf = (pr: RawPullRequest): { project: string | null; ref: string; label: string } => {
    const closing = (pr.closingIssuesReferences?.nodes ?? []).map(toIssue);
    const linked =
      closing.find((i) => i.project) ??
      closing.map((i) => byKey.get(i.key) ?? i).find((i) => i.project) ??
      closing[0];
    if (linked?.project) return { project: linked.project, ref: linked.key, label: label(linked) };
    const self = toIssue(pr);
    if (self.project) return { project: self.project, ref: self.key, label: label(pr) };
    const cited = referencedNumbers(pr.title)
      .map((n) => byKey.get(`${pr.repository.nameWithOwner}#${n}`))
      .find((i) => i !== undefined);
    if (cited) return { project: cited.project, ref: cited.key, label: label(cited) };
    if (linked) return { project: null, ref: linked.key, label: label(linked) };
    return { project: null, ref: self.key, label: label(pr) };
  };

  const out: GhSignal[] = [];
  for (const pr of input.authoredPrs) {
    const t = targetOf(pr);
    const url = githubUrl(pr.repository.nameWithOwner, "pull", pr.number);
    const prInfo = { detail: pr.title, short: `#${pr.number}` };
    if (inWeek(pr.createdAt))
      out.push({ ...t, ...prInfo, date: localDate(pr.createdAt), at: pr.createdAt, kind: "pr_opened", url, state: "ouverte" });
    if (inWeek(pr.mergedAt))
      out.push({ ...t, ...prInfo, date: localDate(pr.mergedAt!), at: pr.mergedAt!, kind: "pr_merged", url, state: "mergée" });
    for (const c of pr.commits?.nodes ?? []) {
      const author = c.commit.author?.user;
      // commits d'autres personnes sur ta PR, sauf ceux où tu es co-auteur (trailer Co-authored-by)
      if (author && !isMe(author) && !coAuthoredByMe(c.commit.messageBody, me)) continue;
      if (inWeek(c.commit.authoredDate)) {
        out.push({
          ...t,
          date: localDate(c.commit.authoredDate),
          at: c.commit.authoredDate,
          kind: "commit",
          url: c.commit.url ?? `${url}/commits`,
          detail: c.commit.messageHeadline ?? `Commit sur la PR #${pr.number}`,
          short: c.commit.abbreviatedOid,
        });
      }
    }
  }
  for (const pr of input.reviewedPrs) {
    const t = targetOf(pr);
    const url = githubUrl(pr.repository.nameWithOwner, "pull", pr.number);
    for (const r of pr.reviews?.nodes ?? []) {
      if (isMe(r.author) && inWeek(r.submittedAt))
        out.push({
          ...t,
          date: localDate(r.submittedAt!),
          at: r.submittedAt!,
          kind: "review",
          url: r.url ?? url,
          detail: pr.title,
          short: `#${pr.number}`,
          state: r.state ? REVIEW_STATE[r.state] : undefined,
        });
    }
  }
  for (const raw of input.commentedIssues) {
    const issue = byKey.get(toIssue(raw).key) ?? toIssue(raw);
    const url = githubUrl(issue.repo, "issues", issue.number);
    for (const c of raw.comments?.nodes ?? []) {
      if (isMe(c.author) && inWeek(c.createdAt)) {
        out.push({
          date: localDate(c.createdAt),
          at: c.createdAt,
          kind: "comment",
          project: issue.project,
          ref: issue.key,
          label: label(issue),
          url: c.url ?? url,
          detail: c.bodyText ? c.bodyText.slice(0, 140) : `Commentaire sur #${issue.number}`,
          short: `#${issue.number}`,
        });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const PR_FIELDS = `number title createdAt mergedAt repository { nameWithOwner } author { login } ${PROJECT_ITEMS}
  closingIssuesReferences(first: 5) { nodes { ${ISSUE_FIELDS} } }`;

interface SearchResult<T> {
  search: { nodes: (T | Record<string, never>)[] };
}
const nodesOf = <T extends { number?: number }>(r: SearchResult<T>) =>
  r.search.nodes.filter((n): n is T => typeof (n as { number?: number }).number === "number");

/** Dépôt personnel : son propriétaire est l'utilisateur lui-même (ex. « EtienneS76/mon-projet »). */
export const isPersonalRepo = (repo: string, login: string) =>
  repo.split("/")[0].toLowerCase() === login.toLowerCase();

/**
 * Collecte en lecture seule l'activité GitHub de la semaine (weekDates = dates YYYY-MM-DD).
 * Les dépôts personnels sont toujours exclus : ce n'est pas du temps à déclarer.
 */
export async function collectGithubWeek(
  client: GitHubClient,
  weekDates: readonly string[],
): Promise<GithubWeek> {
  const since = weekDates[0];
  const { viewer } = await client.query<{ viewer: { login: string } }>(`query { viewer { login } }`);
  const login = viewer.login;

  const [assigned, authored, reviewed, commented] = await Promise.all([
    client.query<SearchResult<RawIssue>>(
      `query { search(type: ISSUE, query: "assignee:@me is:issue is:open", first: 100) { nodes { ... on Issue { ${ISSUE_FIELDS} } } } }`,
    ),
    client.query<SearchResult<RawPullRequest>>(
      `query { search(type: ISSUE, query: "author:@me is:pr updated:>=${since}", first: 50) { nodes { ... on PullRequest {
        ${PR_FIELDS} commits(last: 100) { nodes { commit { authoredDate url messageHeadline messageBody abbreviatedOid author { user { login } } } } } } } } }`,
    ),
    client.query<SearchResult<RawPullRequest>>(
      `query { search(type: ISSUE, query: "reviewed-by:@me is:pr updated:>=${since}", first: 50) { nodes { ... on PullRequest {
        ${PR_FIELDS} reviews(last: 50, author: "${login}") { nodes { submittedAt url state author { login } } } } } } }`,
    ),
    client.query<SearchResult<RawCommentedIssue>>(
      `query { search(type: ISSUE, query: "commenter:@me is:issue updated:>=${since}", first: 50) { nodes { ... on Issue {
        ${ISSUE_FIELDS} comments(last: 50) { nodes { createdAt url bodyText author { login } } } } } } }`,
    ),
  ]);

  const issues = new Map<string, GhIssue>();
  for (const raw of nodesOf(assigned)) issues.set(toIssue(raw).key, toIssue(raw));
  const prs = nodesOf(authored);
  const reviews = nodesOf(reviewed);
  for (const pr of [...prs, ...reviews]) {
    for (const raw of pr.closingIssuesReferences?.nodes ?? []) {
      const i = toIssue(raw);
      if (!issues.has(i.key)) issues.set(i.key, i);
    }
  }
  const comments = nodesOf(commented);
  for (const raw of comments) {
    const i = toIssue(raw);
    if (!issues.has(i.key)) issues.set(i.key, i);
  }

  // Issues citées dans un titre de PR sans « closes » : on va chercher leur valeur « Project ».
  const missing = new Map<string, { owner: string; name: string; number: number }>();
  for (const pr of prs) {
    if ((pr.closingIssuesReferences?.nodes ?? []).length) continue;
    const [owner, name] = pr.repository.nameWithOwner.split("/");
    for (const n of referencedNumbers(pr.title)) {
      const key = `${pr.repository.nameWithOwner}#${n}`;
      if (!issues.has(key)) missing.set(key, { owner, name, number: n });
    }
  }
  if (missing.size) {
    const parts = [...missing.values()]
      .slice(0, 20)
      .map(
        (m, i) =>
          `i${i}: repository(owner: ${JSON.stringify(m.owner)}, name: ${JSON.stringify(m.name)}) { issue(number: ${m.number}) { ${ISSUE_FIELDS} } }`,
      );
    const data = await client
      .query<Record<string, { issue: RawIssue | null } | null>>(`query { ${parts.join("\n")} }`)
      .catch(() => ({}) as Record<string, { issue: RawIssue | null } | null>);
    for (const v of Object.values(data)) {
      if (v?.issue) issues.set(toIssue(v.issue).key, toIssue(v.issue));
    }
  }

  const keep = (repo: string) => !isPersonalRepo(repo, login);
  const all = [...issues.values()].filter((i) => keep(i.repo));
  const byRepo = <T extends RawIssue>(list: T[]) => list.filter((x) => keep(x.repository.nameWithOwner));
  return {
    login,
    issues: all,
    signals: buildSignals({
      login,
      weekDates,
      issues: all,
      authoredPrs: byRepo(prs),
      reviewedPrs: byRepo(reviews),
      commentedIssues: byRepo(comments),
    }),
  };
}

/** Une issue d'un projet GitHub pour la semaine (liste au survol de « N issues »). */
export interface ProjectIssue {
  ref: string;
  number: number;
  title: string;
  repo: string;
  url: string;
}

/**
 * Issues rattachées à chaque projet GitHub (« Project ») dans la semaine : issues connues du board,
 * plus celles qui n'apparaissent que via l'activité (PR, review…). Triées par numéro décroissant.
 */
export function issuesByProject(week: Pick<GithubWeek, "issues" | "signals">): Map<string, ProjectIssue[]> {
  const out = new Map<string, Map<string, ProjectIssue>>();
  const add = (project: string | null, p: ProjectIssue) => {
    if (!project) return;
    const m = out.get(project) ?? new Map<string, ProjectIssue>();
    if (!m.has(p.ref)) m.set(p.ref, p);
    out.set(project, m);
  };
  for (const i of week.issues) {
    add(i.project, { ref: i.key, number: i.number, title: i.title, repo: i.repo, url: issueUrlFromRef(i.key) });
  }
  for (const s of week.signals) {
    const k = s.ref.lastIndexOf("#");
    const number = Number(s.ref.slice(k + 1));
    const title = s.label.replace(/^#\d+\s+/, "");
    add(s.project, { ref: s.ref, number, title, repo: s.ref.slice(0, k), url: issueUrlFromRef(s.ref) });
  }
  return new Map(
    [...out].map(([project, m]) => [project, [...m.values()].sort((a, b) => b.number - a.number)] as const),
  );
}
