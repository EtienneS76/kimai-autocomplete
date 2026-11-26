import { describe, expect, it } from "vitest";
import { normalizeKimaiUrl } from "./url";

describe("normalizeKimaiUrl", () => {
  it("ne garde que l'origine d'une URL collée depuis le navigateur", () => {
    expect(normalizeKimaiUrl("https://time.exemple.fr/fr/timesheet/")).toBe("https://time.exemple.fr");
    expect(normalizeKimaiUrl("  https://x.kimai.cloud/api  ")).toBe("https://x.kimai.cloud");
  });

  it("ajoute https:// et passe http en https", () => {
    expect(normalizeKimaiUrl("time.exemple.fr")).toBe("https://time.exemple.fr");
    expect(normalizeKimaiUrl("http://time.exemple.fr/api")).toBe("https://time.exemple.fr");
    expect(normalizeKimaiUrl("http://localhost:8001/")).toBe("http://localhost:8001");
  });

  it("refuse une saisie vide ou invalide", () => {
    expect(() => normalizeKimaiUrl("")).toThrow();
    expect(() => normalizeKimaiUrl("https://")).toThrow();
  });
});

describe("lien Kimai d'un jour", async () => {
  const { kimaiDayUrl } = await import("./url");
  it("part de l'URL configurée et filtre sur le jour", () => {
    expect(kimaiDayUrl("time.exemple.fr/fr/timesheet/", "2026-11-24")).toBe(
      "https://time.exemple.fr/fr/timesheet/?daterange=24%2F11%2F2026%20-%2024%2F11%2F2026",
    );
  });
});

describe("lien Kimai d'une semaine", async () => {
  const { kimaiWeekUrl } = await import("./url");
  it("page des heures hebdomadaires de la semaine 48", () => {
    expect(kimaiWeekUrl("http://time.exemple.fr/api", "2026-11-23")).toBe("https://time.exemple.fr/fr/quick_entry/2026-11-23");
  });
});
