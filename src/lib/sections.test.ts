import { describe, expect, it } from "vitest";
import { sectionOpen, toggledSection } from "./sections";

describe("sections repliables de Correspondances", () => {
  it("« Relié par défaut » est replié sans valeur mémorisée, les autres ouvertes", () => {
    expect(sectionOpen(null, "byDefault")).toBe(false);
    expect(sectionOpen({ projects: true, issues: true }, "byDefault")).toBe(false);
    expect(sectionOpen(null, "projects")).toBe(true);
    expect(sectionOpen(null, "issues")).toBe(true);
  });

  it("bascule au clic et garde la valeur à mémoriser", () => {
    const s0 = { projects: true, issues: true };
    const s1 = toggledSection(s0, "byDefault");
    expect(s1.byDefault).toBe(true);
    expect(sectionOpen(s1, "byDefault")).toBe(true);
    const s2 = toggledSection(s1, "byDefault");
    expect(s2.byDefault).toBe(false);
    expect(toggledSection(s2, "issues")).toMatchObject({ issues: false, byDefault: false, projects: true });
  });

  it("une valeur mémorisée prime sur le défaut", () => {
    expect(sectionOpen({ projects: false, issues: true, byDefault: true }, "byDefault")).toBe(true);
    expect(sectionOpen({ projects: false, issues: true }, "projects")).toBe(false);
  });
});
