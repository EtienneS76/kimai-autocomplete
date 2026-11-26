import { describe, expect, it } from "vitest";
import { colorKey, segmentColorKey, segmentKey, sharePercent, weekProjectStats } from "./reportStats";

describe("statistiques des barres du Rapport", () => {
  it("part du segment dans la journée", () => {
    expect(sharePercent(135, 450)).toBe(30);
    expect(sharePercent(10, 0)).toBe(0);
  });

  it("total semaine et moyenne par jour travaillé (jours à venir exclus)", () => {
    const s = weekProjectStats([
      { buckets: [{ kimaiProjectId: 1, kimaiActivityId: 9, minutes: 120 }, { minutes: 30 }] },
      { buckets: [{ kimaiProjectId: 1, kimaiActivityId: 9, minutes: 60 }] },
      { buckets: [{ kimaiProjectId: 2, kimaiActivityId: 9, minutes: 240 }] },
      { future: true, buckets: [{ kimaiProjectId: 1, kimaiActivityId: 9, minutes: 999 }] },
    ]);
    expect(s.workedDays).toBe(3);
    expect(s.totals.get(segmentKey(1, 9))).toBe(180);
    expect(s.average(segmentKey(1, 9))).toBe(60);
    expect(s.totals.get(segmentKey(undefined))).toBe(30);
    expect(s.average("absent")).toBe(0);
  });
});

describe("couleur des temps « À définir »", () => {
  it("un projet sans activité est « À définir » : couleur et segment « à définir »", () => {
    expect(colorKey(13, undefined)).toBeUndefined();
    expect(segmentKey(13, undefined)).toBe("none");
    expect(colorKey(undefined, 4)).toBeUndefined();
  });
  it("projet + activité : couleur du projet", () => {
    expect(colorKey(13, 4)).toBe(5);
    expect(segmentKey(13, 4)).toBe("13");
  });
});

describe("barre et pastilles ont la même couleur", () => {
  it("segment d'un projet complet = couleur du projet ; « à définir » = jaune des deux côtés", () => {
    for (const [p, a] of [
      [13, 4],
      [8, 1],
      [13, undefined],
      [undefined, 2],
    ] as [number | undefined, number | undefined][]) {
      expect(segmentColorKey(segmentKey(p, a))).toBe(colorKey(p, a));
    }
    expect(segmentColorKey(segmentKey(13, 4))).toBe(5);
  });
});

describe("état d'une journée du Rapport", async () => {
  const { reportDayState, kimaiMinutesOn } = await import("./reportStats");
  it("« Renseigné sur Kimai » seulement si Kimai couvre vraiment la cible", () => {
    expect(reportDayState({ buckets: [] }, false, 450, 450)).toBe("kimai");
  });
  it("journée occupée par patterns / réunions / absence (rien dans Kimai) : pas « kimai »", () => {
    expect(reportDayState({ buckets: [] }, false, 0, 450)).toBe("busy");
    expect(reportDayState({ buckets: [{ minutes: 0 }] }, false, 120, 450)).toBe("busy");
  });
  it("à venir, absence, ou temps réparti", () => {
    expect(reportDayState({ future: true, buckets: [] }, false)).toBe("future");
    expect(reportDayState({ buckets: [] }, true)).toBe("absent");
    expect(reportDayState({ buckets: [{ minutes: 90 }] }, false, 0, 450)).toBe("active");
  });
  it("minutes Kimai d'un jour : heure locale de l'entrée, hors semaine ignorée", () => {
    const entries = [
      { begin: "2026-11-23T09:00:00+0100", duration: 3600 },
      { begin: "2026-11-23T23:30:00+0100", duration: 1800 },
      { begin: "2026-11-22T23:00:00+0100", duration: 7200 },
      { begin: "2026-11-24T00:15:00+0100", duration: 900 },
    ];
    expect(kimaiMinutesOn(entries, "2026-11-23")).toBe(90);
    expect(kimaiMinutesOn(entries, "2026-11-22")).toBe(120);
  });
});
