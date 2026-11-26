import { describe, expect, it } from "vitest";
import { issuesByProject, type GhIssue, type GhSignal } from "./github";

const issue = (n: number, project: string | null): GhIssue => ({
  key: `acme/app#${n}`,
  number: n,
  title: `Issue ${n}`,
  repo: "acme/app",
  board: "Squad Produit",
  project,
  status: "In progress",
});

describe("issues par projet GitHub", () => {
  it("regroupe issues du board et issues vues via l'activité, sans doublon", () => {
    const signals: GhSignal[] = [
      { date: "2026-11-24", kind: "commit", project: "API", ref: "acme/app#3", label: "#3 Issue 3" },
      { date: "2026-11-24", kind: "review", project: "API", ref: "acme/app#9", label: "#9 Depuis une PR" },
    ];
    const m = issuesByProject({ issues: [issue(3, "API"), issue(5, "DECL"), issue(7, null)], signals });
    expect(m.get("API")?.map((i) => i.number)).toEqual([9, 3]);
    expect(m.get("API")?.[0]).toMatchObject({ title: "Depuis une PR", url: "https://github.com/acme/app/issues/9" });
    expect(m.get("DECL")).toHaveLength(1);
    expect(m.has("null")).toBe(false);
  });
});
