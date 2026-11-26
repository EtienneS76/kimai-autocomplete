import { describe, expect, it } from "vitest";
import { GITHUB_TOKEN_URL, shouldShowTour } from "./onboarding";

describe("visite guidée", () => {
  const empty = { kimaiToken: "", githubToken: "", calendarIcsUrl: "" };
  it("s'affiche au premier lancement sans aucune clé", () => {
    expect(shouldShowTour(empty, false)).toBe(true);
  });
  it("ne s'affiche plus une fois terminée ou passée", () => {
    expect(shouldShowTour(empty, true)).toBe(false);
  });
  it("ne s'affiche pas si une clé est déjà renseignée", () => {
    expect(shouldShowTour({ ...empty, kimaiToken: "x" }, false)).toBe(false);
    expect(shouldShowTour({ ...empty, calendarIcsUrl: "https://…" }, false)).toBe(false);
  });
  it("lien GitHub pré-rempli en lecture seule", () => {
    expect(GITHUB_TOKEN_URL).toContain("scopes=repo,read:project");
  });
});

describe("navigation du stepper", async () => {
  const { tourNav, TOUR_STEPS } = await import("./onboarding");
  it("Kimai → GitHub → Agenda → terminé", () => {
    expect(TOUR_STEPS).toEqual(["kimai", "github", "agenda"]);
    expect(tourNav(0, "next")).toBe(1);
    expect(tourNav(1, "skip")).toBe(2);
    expect(tourNav(2, "next")).toBe("done");
  });
  it("précédent ne descend pas sous la première étape", () => {
    expect(tourNav(0, "prev")).toBe(0);
    expect(tourNav(2, "prev")).toBe(1);
  });
});
