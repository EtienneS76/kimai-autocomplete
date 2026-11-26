import { describe, expect, it } from "vitest";
import { formatDuration, isoWeekNumber, longDayLabel, monthWeeks, toIsoDate, weekTitle } from "./dates";
import { DEFAULT_SETTINGS } from "./types";

describe("cible journalière par défaut", () => {
  it("vaut 7 h 30 par jour et 37 h 30 sur 5 jours", () => {
    const perDay = DEFAULT_SETTINGS.dailyTargetHours * 60;
    expect(formatDuration(perDay)).toBe("7 h 30");
    expect(formatDuration(perDay * DEFAULT_SETTINGS.workDays.length)).toBe("37 h 30");
  });
});

describe("semaines ISO", () => {
  it("numérote les semaines selon ISO 8601, y compris à cheval sur deux années", () => {
    expect(isoWeekNumber(new Date(2026, 10, 23))).toEqual({ week: 48, year: 2026 });
    expect(isoWeekNumber(new Date(2026, 10, 29))).toEqual({ week: 48, year: 2026 });
    expect(isoWeekNumber(new Date(2025, 11, 29))).toEqual({ week: 1, year: 2026 }); // lundi 29/12/2025
    expect(isoWeekNumber(new Date(2027, 0, 1))).toEqual({ week: 53, year: 2026 }); // vendredi 01/01/2027
    expect(isoWeekNumber(new Date(2027, 0, 4))).toEqual({ week: 1, year: 2027 });
  });

  it("titre de semaine, sur un ou deux mois", () => {
    expect(weekTitle(new Date(2026, 10, 23))).toBe("novembre 2026 – Semaine 48");
    expect(weekTitle(new Date(2026, 10, 30))).toBe("novembre – décembre 2026 – Semaine 49");
    expect(weekTitle(new Date(2026, 11, 28))).toBe("décembre 2026 – janvier 2027 – Semaine 53");
  });

  it("liste les semaines d'un mois", () => {
    expect(monthWeeks(2026, 10).map(toIsoDate)).toEqual([
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
    ]);
  });
});

describe("longDayLabel", () => {
  it("écrit le jour en entier", () => {
    expect(longDayLabel("2026-11-23")).toBe("Lundi 23");
    expect(longDayLabel("2026-11-25")).toBe("Mercredi 25");
  });
});

describe("calendrier sans week-end", async () => {
  const { weekdayDates } = await import("./dates");
  it("ne génère que lundi → vendredi", () => {
    expect(weekdayDates(new Date(2026, 10, 23))).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
  });
});
