import { describe, expect, it } from "vitest";
import {
  allocateGithub,
  allocateGithubDetailed,
  dayBuckets,
  freeSlots,
  guessKimaiProject,
  isInProgress,
  prefillMapping,
  splitMinutes,
  type Busy,
} from "./allocation";
import { buildSignals, isPersonalRepo, issueUrlFromRef, referencedNumbers, type GhIssue, type GhSignal, type RawPullRequest } from "./github";
import { timeToMinutes } from "./dates";
import type { Referential } from "./referential";

const sig = (date: string, project: string | null, kind: GhSignal["kind"] = "commit", n = 1): GhSignal => ({
  date,
  kind,
  project,
  ref: `acme/app#${n}`,
  label: `#${n} Issue ${n}`,
});

describe("splitMinutes", () => {
  it("répartit au prorata, par quarts d'heure, avec un total exact", () => {
    expect(splitMinutes(360, [3, 1])).toEqual([270, 90]);
    const r = splitMinutes(400, [1, 1, 1]); // 26 quarts + 10 min de reliquat
    expect(r.reduce((a, b) => a + b, 0)).toBe(400);
    expect(r.slice(1).every((m) => m % 15 === 0)).toBe(true);
    expect(splitMinutes(0, [1, 2])).toEqual([0, 0]);
  });
});

describe("dayBuckets", () => {
  const issues: GhIssue[] = [
    { key: "r#1", number: 1, title: "API v2", repo: "r", board: "Squad", project: "API", status: "🔥 In progress" },
    { key: "r#2", number: 2, title: "Navette", repo: "r", board: "Squad", project: "Navette", status: "In Progress" },
    { key: "r#3", number: 3, title: "Backlog", repo: "r", board: "Squad", project: "Tech", status: "🍭 Backlog" },
  ];

  it("pondère par les signaux du jour", () => {
    const b = dayBuckets("2026-11-24", [sig("2026-11-24", "API"), sig("2026-11-24", "API", "pr_opened"), sig("2026-11-24", "Navette")], issues);
    expect(b.map((x) => [x.project, x.weight])).toEqual([
      ["API", 3],
      ["Navette", 1],
    ]);
  });

  it("jour sans signal : issues « In progress » à parts égales, sinon « À trier »", () => {
    expect(dayBuckets("2026-11-25", [], issues).map((x) => [x.project, x.weight])).toEqual([
      ["API", 1],
      ["Navette", 1],
    ]);
    expect(dayBuckets("2026-11-25", [], [issues[2]])).toEqual([{ project: null, weight: 1, labels: [], lines: [] }]);
    expect(isInProgress("🔥 In progress")).toBe(true);
    expect(isInProgress("🔧 Technical review")).toBe(false);
  });

  it("range les lignes de détail par section : commits d'un côté, reviews et commentaires de l'autre", () => {
    const b = dayBuckets("2026-11-24", [sig("2026-11-24", "API", "commit", 1), sig("2026-11-24", "API", "review", 2), sig("2026-11-24", "API", "comment", 2)], issues);
    expect(b[0].lines).toEqual([
      { section: "Commits", text: "#1 Issue 1" },
      { section: "Reviews", text: "#2 Issue 2" },
    ]);
  });
});

describe("allocateGithub", () => {
  const busy: Busy[] = [
    { date: "2026-11-24", start: "09:30", durationMinutes: 30 }, // daily
    { date: "2026-11-24", start: "14:00", durationMinutes: 90 }, // refinement
    { date: "2026-11-24", start: "14:30", durationMinutes: 30 }, // chevauche le refinement
  ];

  it("remplit exactement le restant, sans chevaucher les autres blocs, entre 09:00 et 18:30", () => {
    const drafts = allocateGithub({
      days: ["2026-11-24"],
      targetMinutes: 450,
      busy,
      signals: [sig("2026-11-24", "API"), sig("2026-11-24", "API"), sig("2026-11-24", "API"), sig("2026-11-24", "Navette", "commit", 2)],
      issues: [],
      mapping: { API: { kimaiProjectId: 10, kimaiActivityId: 20 } },
    });
    const total = drafts.reduce((s, d) => s + d.durationMinutes, 0);
    expect(total).toBe(450 - 120);
    const api = drafts.filter((d) => d.kimaiProjectId === 10).reduce((s, d) => s + d.durationMinutes, 0);
    expect(api).toBe(255); // 3/4 de 330 → 247,5 arrondi au quart + reliquat
    expect(drafts.filter((d) => d.kimaiProjectId === undefined).every((d) => d.source === "github")).toBe(true);

    const intervals = [
      ...busy.map((b) => [timeToMinutes(b.start), timeToMinutes(b.start) + b.durationMinutes]),
      ...drafts.map((d) => [timeToMinutes(d.start), timeToMinutes(d.start) + d.durationMinutes]),
    ];
    for (const d of drafts) {
      const s = timeToMinutes(d.start);
      const e = s + d.durationMinutes;
      expect(s).toBeGreaterThanOrEqual(9 * 60);
      expect(e).toBeLessThanOrEqual(18 * 60 + 30);
      const overlaps = intervals.filter(([a, b]) => a < e && s < b);
      expect(overlaps).toHaveLength(1); // lui-même
    }
  });

  it("ne propose rien quand la journée est déjà pleine", () => {
    const full: Busy[] = [{ date: "2026-11-24", start: "09:00", durationMinutes: 450 }];
    expect(allocateGithub({ days: ["2026-11-24"], targetMinutes: 450, busy: full, signals: [], issues: [], mapping: {} })).toEqual([]);
  });

  it("calcule les créneaux libres", () => {
    expect(freeSlots("2026-11-24", busy)).toEqual([
      [540, 570],
      [600, 840],
      [930, 1110],
    ]);
  });
});

describe("rattachement des PR aux issues", () => {
  const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"];
  const issue = (n: number, project: string | null) => ({
    number: n,
    title: `Issue ${n}`,
    repository: { nameWithOwner: "acme/app" },
    projectItems: { nodes: project ? [{ project: { title: "Squad Produit" }, field: { name: project }, status: { name: "🔥 In progress" } }] : [] },
  });
  const pr = (n: number, title: string, closing: ReturnType<typeof issue>[]): RawPullRequest => ({
    number: n,
    title,
    repository: { nameWithOwner: "acme/app" },
    createdAt: "2026-11-24T10:00:00Z",
    mergedAt: null,
    closingIssuesReferences: { nodes: closing },
    commits: { nodes: [{ commit: { authoredDate: "2026-11-25T09:00:00Z", author: { user: { login: "EtienneS76" } } } }, { commit: { authoredDate: "2026-11-25T09:00:00Z", author: { user: { login: "autre" } } } }] },
  });

  it("via « closes », sinon via le numéro cité dans le titre", () => {
    const known: GhIssue[] = [
      { key: "acme/app#7989", number: 7989, title: "Refus", repo: "acme/app", board: "Squad Produit", project: "Congés", status: null },
    ];
    const signals = buildSignals({
      login: "etiennes76",
      weekDates: week,
      issues: known,
      authoredPrs: [pr(1, "Fix 10839: maintenue", [issue(10839, "API")]), pr(2, "Feat 7989 : Commentaires de refus", [])],
      reviewedPrs: [],
      commentedIssues: [],
    });
    expect(signals.map((s) => `${s.date} ${s.kind} ${s.project}`)).toEqual([
      "2026-11-24 pr_opened API",
      "2026-11-24 pr_opened Congés",
      "2026-11-25 commit API",
      "2026-11-25 commit Congés",
    ]);
    expect(referencedNumbers("Fix 10839: rendre #12 optionnel")).toEqual([10839, 12]);
    expect(signals.find((s) => s.kind === "commit")?.url).toBe("https://github.com/acme/app/pull/1/commits");
    expect(signals.find((s) => s.kind === "pr_opened")?.url).toBe("https://github.com/acme/app/pull/1");
    expect(issueUrlFromRef("acme/app#10839")).toBe("https://github.com/acme/app/issues/10839");
  });

  it("compte les commits où le login est en Co-authored-by, même sur une PR d'un autre auteur", () => {
    const coAuthored: RawPullRequest = {
      number: 3,
      title: "Feat 7989 : Commentaires de refus",
      repository: { nameWithOwner: "acme/app" },
      createdAt: "2026-11-30T10:00:00Z",
      mergedAt: null,
      commits: {
        nodes: [
          {
            commit: {
              authoredDate: "2026-11-25T09:00:00Z",
              author: { user: { login: "autre" } },
              messageBody: "Co-authored-by: Florent <123+etiennes76@users.noreply.github.com>",
            },
          },
          {
            commit: {
              authoredDate: "2026-11-25T10:00:00Z",
              author: { user: { login: "autre" } },
              messageBody: "Co-authored-by: Florent <etiennes76-bis@users.noreply.github.com>",
            },
          },
        ],
      },
    };
    const signals = buildSignals({
      login: "etiennes76",
      weekDates: week,
      issues: [],
      authoredPrs: [coAuthored],
      reviewedPrs: [],
      commentedIssues: [],
    });
    expect(signals.filter((s) => s.kind === "commit").map((s) => s.date)).toEqual(["2026-11-25"]);
  });
});

describe("correspondance Project GitHub → Kimai", () => {
  const ref: Referential = {
    syncedAt: "",
    customers: [],
    projects: [
      { id: 1, name: "[FY27] - RHX : Accueil", customer: 1 },
      { id: 2, name: "[FY27] - RHX : API publique", customer: 1 },
      { id: 3, name: "[FY27] - RHX : Maintenance", customer: 1 },
      { id: 4, name: "Interne", customer: 2 },
    ],
    activities: [
      { id: 7, name: "Développement", project: null },
      { id: 8, name: "Conception", project: null },
    ],
  };

  it("devine le projet par le nom, préfixe [XXX] ignoré, et met « Développement » par défaut", () => {
    expect(guessKimaiProject(ref, "Accueil")).toBe(1);
    expect(guessKimaiProject(ref, "API")).toBe(2);
    expect(guessKimaiProject(ref, "Légal")).toBeUndefined();
    const m = prefillMapping({ Maintenance: { kimaiProjectId: 4 } }, ["API", "Maintenance", "Légal"], ref, [7]);
    expect(m).toEqual({ API: { kimaiProjectId: 2, kimaiActivityId: 7 }, Maintenance: { kimaiProjectId: 4 } });
  });
});

describe("dépôts personnels", () => {
  it("reconnaît un dépôt dont l'utilisateur est propriétaire", () => {
    expect(isPersonalRepo("EtienneS76/Launcher-CoC", "etiennes76")).toBe(true);
    expect(isPersonalRepo("acme/app", "EtienneS76")).toBe(false);
  });
});

describe("association directe d'une issue", () => {
  it("prend le pas sur la valeur « Project » et forme son propre paquet", () => {
    const signals: GhSignal[] = [
      { date: "2026-11-24", kind: "commit", project: null, ref: "acme/app#10824", label: "#10824 Déclaration" },
      { date: "2026-11-24", kind: "commit", project: "API", ref: "acme/app#10839", label: "#10839 Flux" },
    ];
    const { drafts, days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals,
      issues: [],
      mapping: { API: { kimaiProjectId: 1, kimaiActivityId: 2 } },
      issueOverrides: { "acme/app#10824": { kimaiProjectId: 5, kimaiActivityId: 6 } },
    });
    expect(
      days[0].buckets.map((b) => [b.kimaiProjectId, b.minutes]).sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0)),
    ).toEqual([
      [1, 30],
      [5, 30],
    ]);
    expect(drafts.every((d) => d.kimaiProjectId !== undefined)).toBe(true);
    expect(drafts.map((d) => d.id)).toContain("github:2026-11-24:issue:acme/app#10824:0");
  });
});

describe("jours à venir", () => {
  it("aucune répartition GitHub après aujourd'hui", () => {
    const { drafts, days } = allocateGithubDetailed({
      days: ["2026-11-25", "2026-11-26", "2026-11-27"],
      targetMinutes: 60,
      busy: [],
      signals: [],
      issues: [],
      mapping: {},
      today: "2026-11-26",
    });
    expect(new Set(drafts.map((d) => d.date))).toEqual(new Set(["2026-11-25", "2026-11-26"]));
    expect(days.find((d) => d.date === "2026-11-27")).toMatchObject({ future: true, buckets: [] });
  });
});

describe("projet par défaut", () => {
  it("s'applique aux issues sans projet GitHub, après les liaisons directes", () => {
    const signals: GhSignal[] = [
      { date: "2026-11-24", kind: "commit", project: null, ref: "r#1", label: "#1 Sans projet" },
      { date: "2026-11-24", kind: "commit", project: null, ref: "r#2", label: "#2 Reliée" },
      { date: "2026-11-24", kind: "commit", project: "API", ref: "r#3", label: "#3 API" },
    ];
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 90,
      busy: [],
      signals,
      issues: [],
      mapping: { API: { kimaiProjectId: 1, kimaiActivityId: 2 } },
      issueOverrides: { "r#2": { kimaiProjectId: 5, kimaiActivityId: 6 } },
      defaultAssignment: { kimaiProjectId: 9, kimaiActivityId: 10 },
    });
    expect(days[0].buckets.map((b) => b.kimaiProjectId).sort()).toEqual([1, 5, 9]);
    expect(days[0].buckets.every((b) => b.kimaiActivityId !== undefined)).toBe(true);
  });

  it("un projet GitHub sans correspondance Kimai part sur le projet par défaut, avec ses lignes", () => {
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals: [{ date: "2026-11-24", kind: "review", project: "Inconnu", ref: "r#1", label: "#1 PR" }],
      issues: [],
      mapping: {},
      issueOverrides: {},
      defaultAssignment: { kimaiProjectId: 9, kimaiActivityId: 10 },
    });
    expect(days[0].buckets.map((b) => b.kimaiProjectId)).toEqual([9]);
  });

  it("sans projet par défaut complet, l'issue reste à définir", () => {
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals: [{ date: "2026-11-24", kind: "commit", project: null, ref: "r#1", label: "#1" }],
      issues: [],
      mapping: {},
      defaultAssignment: { kimaiProjectId: 9 },
    });
    expect(days[0].buckets[0].kimaiProjectId).toBeUndefined();
  });

  it("une affectation vide (retirée) laisse l'issue hériter du défaut", () => {
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals: [{ date: "2026-11-24", kind: "commit", project: null, ref: "r#1", label: "#1" }],
      issues: [],
      mapping: {},
      issueOverrides: { "r#1": {} },
      defaultAssignment: { kimaiProjectId: 9, kimaiActivityId: 10 },
    });
    expect(days[0].buckets[0]).toMatchObject({ kimaiProjectId: 9, kimaiActivityId: 10 });
  });

  it("priorité : affectation propre > projet GitHub > défaut", () => {
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals: [{ date: "2026-11-24", kind: "commit", project: "API", ref: "r#1", label: "#1" }],
      issues: [],
      mapping: { API: { kimaiProjectId: 1, kimaiActivityId: 2 } },
      issueOverrides: { "r#1": { kimaiProjectId: 5, kimaiActivityId: 6 } },
      defaultAssignment: { kimaiProjectId: 9, kimaiActivityId: 10 },
    });
    expect(days[0].buckets[0]).toMatchObject({ kimaiProjectId: 5, kimaiActivityId: 6 });
  });

  it("une issue avec projet GitHub relié n'utilise pas le défaut", () => {
    const { days } = allocateGithubDetailed({
      days: ["2026-11-24"],
      targetMinutes: 60,
      busy: [],
      signals: [{ date: "2026-11-24", kind: "commit", project: "API", ref: "r#1", label: "#1" }],
      issues: [],
      mapping: { API: { kimaiProjectId: 1, kimaiActivityId: 2 } },
      defaultAssignment: { kimaiProjectId: 9, kimaiActivityId: 10 },
    });
    expect(days[0].buckets[0]).toMatchObject({ kimaiProjectId: 1, kimaiActivityId: 2 });
  });
});
