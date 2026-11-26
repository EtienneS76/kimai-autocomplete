import { describe, expect, it } from "vitest";
import type { KimaiActivity } from "./kimai";
import {
  defaultFavoriteActivityIds,
  filterProjects,
  matchesQuery,
  projectCustomers,
  projectGroup,
  projectGroups,
  projectsOfCustomer,
  highlightRanges,
  orderThemes,
  projectTheme,
  splitActivities,
  splitActivityName,
  splitProjectName,
  type ProjectOption,
} from "./referential";

describe("projectGroup", () => {
  it("extrait le préfixe entre crochets", () => {
    expect(projectGroup("[RHX] Paie")).toBe("RHX");
    expect(projectGroup("  [Data & BI]Reporting")).toBe("Data & BI");
    expect(projectGroup("Projet sans préfixe")).toBeNull();
    expect(projectGroup("Paie [RHX]")).toBeNull();
    expect(projectGroup("[] vide")).toBeNull();
  });
});

describe("recherche et filtre des projets", () => {
  const options: ProjectOption[] = [
    { id: 1, name: "[RHX] Paie", customerId: 1, customer: "Acme", group: "RHX", theme: "T", detail: "D" },
    { id: 2, name: "[RHX] Congés", customerId: 1, customer: "Acme", group: "RHX", theme: "T", detail: "D" },
    { id: 3, name: "[Compta] Écritures", customerId: 2, customer: "Société Générale", group: "Compta", theme: "T", detail: "D" },
    { id: 4, name: "Interne", customerId: 1, customer: "Acme", group: null, theme: "T", detail: "D" },
    { id: 5, name: "[Compta] Bilan", customerId: 1, customer: "Acme", group: "Compta", theme: "T", detail: "D" },
  ];

  it("ignore la casse et les accents, sur le nom et le client", () => {
    expect(matchesQuery("Congés payés", "CONGES")).toBe(true);
    expect(filterProjects(options, "ecritures", { kind: "all" }).map((o) => o.id)).toEqual([3]);
    expect(filterProjects(options, "societe", { kind: "all" }).map((o) => o.id)).toEqual([3]);
    expect(filterProjects(options, "rhx conges", { kind: "all" }).map((o) => o.id)).toEqual([2]);
  });

  it("filtre par préfixe ou sans préfixe, et compte les groupes", () => {
    expect(filterProjects(options, "", { kind: "group", group: "RHX" }).map((o) => o.id)).toEqual([1, 2]);
    expect(filterProjects(options, "", { kind: "none" }).map((o) => o.id)).toEqual([4]);
    expect(projectGroups(options)).toEqual({
      groups: [
        { group: "Compta", count: 2 },
        { group: "RHX", count: 2 },
      ],
      ungrouped: 1,
    });
  });

  it("combine le filtre par client et le filtre par préfixe", () => {
    expect(projectCustomers(options)).toEqual([
      { id: 1, name: "Acme", count: 4 },
      { id: 2, name: "Société Générale", count: 1 },
    ]);
    expect(filterProjects(options, "", { kind: "all" }, 2).map((o) => o.id)).toEqual([3]);
    expect(filterProjects(options, "", { kind: "group", group: "Compta" }, 1).map((o) => o.id)).toEqual([5]);
    expect(filterProjects(options, "", { kind: "group", group: "Compta" }, null).map((o) => o.id)).toEqual([3, 5]);
    expect(projectGroups(projectsOfCustomer(options, 2))).toEqual({ groups: [{ group: "Compta", count: 1 }], ungrouped: 0 });
  });
});

describe("activités favorites", () => {
  const act = (id: number, name: string): KimaiActivity => ({ id, name, project: null });
  const activities = [
    act(1, "Développement"),
    act(2, "Conception (Architecture, specs)"),
    act(3, "rituel agile"),
    act(4, "Developpement front"),
    act(5, "Support"),
    act(6, "Réunion de conception"),
  ];

  it("initialise les favoris par défaut sans tenir compte de la casse ni des accents", () => {
    expect(defaultFavoriteActivityIds(activities)).toEqual([1, 2, 3, 4]);
  });

  it("sépare favoris et autres, filtrés et triés", () => {
    const { favorites, others } = splitActivities(activities, [1, 3], "");
    expect(favorites.map((a) => a.id)).toEqual([1, 3]);
    expect(others.map((a) => a.name)).toEqual([
      "Conception (Architecture, specs)",
      "Developpement front",
      "Réunion de conception",
      "Support",
    ]);
    const searched = splitActivities(activities, [1, 3], "developpement");
    expect(searched.favorites.map((a) => a.id)).toEqual([1]);
    expect(searched.others.map((a) => a.id)).toEqual([4]);
  });
});

describe("affichage des noms", () => {
  it("retire le préfixe et sépare sur « : »", () => {
    expect(splitProjectName("[FY27] - Modélisation : nouvelle DECL")).toEqual({ main: "Modélisation", secondary: "nouvelle DECL" });
    expect(splitProjectName("[FY27] - RHX : Accueil")).toEqual({ main: "RHX", secondary: "Accueil" });
    expect(splitProjectName("Interne (transfert de compétences)")).toEqual({ main: "Interne (transfert de compétences)" });
    expect(splitActivityName("Conception (Architecture, refinement,...)")).toEqual({ main: "Conception", secondary: "Architecture, refinement,..." });
    expect(splitActivityName("Développement")).toEqual({ main: "Développement" });
  });

  it("surligne la recherche sans tenir compte des accents", () => {
    expect(highlightRanges("Congés/Absences", "conges")).toEqual([[0, 6]]);
    expect(highlightRanges("Développement front", "dev front")).toEqual([[0, 3], [14, 19]]);
    expect(highlightRanges("Paie", "")).toEqual([]);
  });
});

describe("thèmes de projets", () => {
  it("extrait préfixe, thème et détail", () => {
    expect(projectTheme("[FY27] - RHX : Accueil")).toEqual({ prefix: "FY27", theme: "RHX", detail: "Accueil" });
    expect(projectTheme("[FY27] -  Modélisation : nouvelle DECL (scope 12/26)")).toEqual({ prefix: "FY27", theme: "Modélisation", detail: "nouvelle DECL (scope 12/26)" });
    expect(projectTheme("[FY27] Production paie : Synthèse multi-dossiers")).toEqual({ prefix: "FY27", theme: "Production paie", detail: "Synthèse multi-dossiers" });
    expect(projectTheme("[FY27 - Q2] - Gamme paie : optimisation")).toEqual({ prefix: "FY27 - Q2", theme: "Gamme paie", detail: "optimisation" });
    expect(projectTheme("[Transverse] Navigation microfrontend")).toEqual({ prefix: "Transverse", theme: "Autres", detail: "Navigation microfrontend" });
    expect(projectTheme("Absences")).toEqual({ prefix: null, theme: "Autres", detail: "Absences" });
  });

  it("ordonne : épinglées, utilisées, alphabétique, « Autres » en dernier", () => {
    const themes = ["DECL", "Autres", "Modélisation", "RHX", "API paie", "IJSS"];
    expect(orderThemes(themes, ["RHX"], new Set(["ijss"]))).toEqual(["RHX", "IJSS", "API paie", "DECL", "Modélisation", "Autres"]);
    expect(orderThemes(themes, ["decl", "RHX"], new Set())).toEqual(["DECL", "RHX", "API paie", "IJSS", "Modélisation", "Autres"]);
  });
});
