import { describe, expect, it } from "vitest";
import { DEFAULT_PATTERNS, expandFills, expandPatterns, weekdaysOnly } from "./patterns";
import type { Pattern } from "./types";

// Jeu d'essai (il n'y a plus de patterns par défaut).
const SAMPLE: Pattern[] = [
  { id: "daily", label: "Daily", days: [1, 2, 3, 4, 5], start: "09:30", durationMinutes: 30, enabled: true },
  { id: "refinement", label: "Refinement", days: [4], start: "14:00", durationMinutes: 60, enabled: true },
];
import { startOfWeek } from "./dates";

describe("expandPatterns", () => {
  const monday = new Date(2026, 10, 23); // lundi 23 novembre 2026

  it("place le daily chaque jour ouvré et le refinement le jeudi", () => {
    const entries = expandPatterns(SAMPLE, monday, [1, 2, 3, 4, 5]);
    expect(entries.filter((e) => e.label === "Daily").map((e) => e.date)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
    ]);
    expect(entries.filter((e) => e.label === "Refinement").map((e) => e.date)).toEqual([
      "2026-11-26",
    ]);
  });

  it("ignore les patterns désactivés et les jours non travaillés", () => {
    const patterns = SAMPLE.map((p) =>
      p.id === "refinement" ? { ...p, enabled: false } : p,
    );
    const entries = expandPatterns(patterns, monday, [1, 2, 3]);
    expect(entries).toHaveLength(3);
    expect(entries.every((e) => e.label === "Daily")).toBe(true);
  });

  it("laisse les patterns de remplissage au calcul dynamique", () => {
    const fill: Pattern = { ...SAMPLE[0], id: "fill", mode: "fill" };
    expect(expandPatterns([fill], monday, [1, 2, 3, 4, 5])).toEqual([]);
  });

  it("startOfWeek renvoie le lundi", () => {
    expect(startOfWeek(new Date(2026, 10, 29)).getDate()).toBe(23); // dimanche → lundi 23
    expect(startOfWeek(new Date(2026, 10, 23)).getDate()).toBe(23);
  });
});

describe("expandFills", () => {
  const monday = new Date(2026, 10, 23);
  const fill: Pattern = {
    id: "rest",
    label: "Temps restant",
    days: [1, 2, 3, 4, 5],
    start: "09:00",
    durationMinutes: 0,
    mode: "fill",
    enabled: true,
    kimaiProjectId: 12,
    kimaiActivityId: 34,
  };

  it("couvre la cible puis diminue quand une autre entrée est ajoutée", () => {
    const empty = expandFills([fill], [], monday, [1], 450, []);
    expect(empty.reduce((sum, e) => sum + e.durationMinutes, 0)).toBe(450);

    const withMeeting = expandFills(
      [fill],
      [],
      monday,
      [1],
      450,
      [{ date: "2026-11-23", start: "09:30", durationMinutes: 90 }],
    );
    expect(withMeeting.reduce((sum, e) => sum + e.durationMinutes, 0)).toBe(360);
    expect(withMeeting.every((e) => e.kimaiProjectId === 12 && e.kimaiActivityId === 34)).toBe(true);
  });

  it("partage le reste entre plusieurs compléments et ignore les absences", () => {
    const manual = {
      id: "manual-fill:one",
      date: "2026-11-23",
      start: "09:00",
      label: "Complément du jour",
    };
    const entries = expandFills([fill], [manual], monday, [1], 451, []);
    expect(entries.filter((e) => e.date === "2026-11-23")).toHaveLength(2);
    expect(entries.reduce((sum, e) => sum + e.durationMinutes, 0)).toBe(451);
    expect(expandFills([fill], [manual], monday, [1], 450, [], ["2026-11-23"])).toEqual([]);
  });

  it("un complément à durée fixe prend ces minutes, le reste revient au temps restant", () => {
    const timed = { id: "manual-fill:timed", date: "2026-11-23", start: "09:00", label: "Relecture", minutes: 60 };
    const entries = expandFills([fill], [timed], monday, [1], 450, []);
    expect(entries.find((e) => e.label === "Relecture")?.durationMinutes).toBe(60);
    expect(entries.reduce((sum, e) => sum + e.durationMinutes, 0)).toBe(450);
  });
});

describe("weekdaysOnly", () => {
  it("retire samedi et dimanche des patterns enregistrés", () => {
    const base = { label: "x", start: "09:00", durationMinutes: 30, enabled: true };
    const kept = { ...base, id: "a", days: [1, 2] as Pattern["days"] };
    const out = weekdaysOnly([kept, { ...base, id: "b", days: [5, 6, 7] }]);
    expect(out[0]).toBe(kept);
    expect(out[1].days).toEqual([5]);
  });
});

describe("patterns par défaut", () => {
  it("il n'y en a aucun", () => {
    expect(DEFAULT_PATTERNS).toEqual([]);
  });
});
