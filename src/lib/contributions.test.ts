import { describe, expect, it } from "vitest";
import { contributionCount, contributionDetail, contributionsLabel, mappingTarget } from "./contributions";
import type { GhSignalKind } from "./github";

describe("contributions", () => {
  it("additionne tous les types et accorde le libellé", () => {
    const k = new Map<GhSignalKind, number>([
      ["commit", 3],
      ["review", 2],
      ["pr_opened", 1],
    ]);
    expect(contributionCount(k)).toBe(6);
    expect(contributionsLabel(6)).toBe("6 contributions");
    expect(contributionsLabel(1)).toBe("1 contribution");
    expect(contributionDetail(k).map((d) => d.text)).toEqual(["3 commits", "1 PR ouverte", "2 reviews"]);
  });
});

describe("cible de navigation depuis le Rapport", () => {
  it("projet GitHub → ligne du projet", () => {
    expect(mappingTarget({ ref: "r#1", githubProject: "API", ownAssignment: true, hasDefault: true })).toEqual({
      kind: "project",
      project: "API",
    });
  });
  it("sans projet, héritant du défaut → « Relié par défaut »", () => {
    expect(mappingTarget({ ref: "r#1", githubProject: null, ownAssignment: false, hasDefault: true })).toEqual({
      kind: "issue",
      ref: "r#1",
      section: "byDefault",
    });
  });
  it("sans projet, affectation propre ou sans défaut → « Issues sans projet »", () => {
    expect(mappingTarget({ ref: "r#1", githubProject: null, ownAssignment: true, hasDefault: true }).kind).toBe("issue");
    expect(mappingTarget({ ref: "r#1", githubProject: null, ownAssignment: false, hasDefault: false })).toMatchObject({
      section: "issues",
    });
  });
});

describe("libellé des liens de contribution", async () => {
  const { signalLinkLabel } = await import("./contributions");
  it("reconnaît PR, commits, commit, commentaire", () => {
    expect(signalLinkLabel("https://github.com/acme/app/pull/42")).toBe("PR #42 · app");
    expect(signalLinkLabel("https://github.com/acme/app/pull/42/commits")).toBe("Commits de la PR #42 · app");
    expect(signalLinkLabel("https://github.com/acme/app/commit/a1b2c3d4e5f6")).toBe("Commit a1b2c3d · app");
    expect(signalLinkLabel("https://github.com/acme/app/issues/7#issuecomment-1")).toBe("Commentaire sur #7 · app");
    expect(signalLinkLabel("https://example.com/x")).toBe("example.com/x");
  });
});

describe("regroupement des contributions", async () => {
  const { groupContributions } = await import("./contributions");
  it("par type (PR ouvertes + mergées ensemble) et par ordre chronologique", () => {
    const g = groupContributions([
      { kind: "commit" as const, date: "2026-11-24", at: "2026-11-24T15:00:00Z" },
      { kind: "pr_merged" as const, date: "2026-11-24", at: "2026-11-24T17:00:00Z" },
      { kind: "commit" as const, date: "2026-11-24", at: "2026-11-24T09:00:00Z" },
      { kind: "pr_opened" as const, date: "2026-11-24", at: "2026-11-24T10:00:00Z" },
      { kind: "review" as const, date: "2026-11-23" },
    ]);
    expect(g.map((x) => [x.key, x.items.length])).toEqual([
      ["pr", 2],
      ["commit", 2],
      ["review", 1],
    ]);
    expect(g[0].items[0].kind).toBe("pr_opened");
    expect(g[1].items[0].at).toBe("2026-11-24T09:00:00Z");
  });
});
