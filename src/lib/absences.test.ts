import { describe, expect, it } from "vitest";
import { applyAbsences, findDefaultAbsence } from "./absences";
import type { KimaiTimesheet } from "./kimai";
import type { Referential } from "./referential";
import { planWeek } from "./sync";
import type { DraftEntry } from "./types";

const week = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"];
const settings = { dailyTargetHours: 7.5, absenceProjectId: 10, absenceActivityId: 20 };
const draft = (id: string, date: string, start: string, source: DraftEntry["source"] = "pattern"): DraftEntry => ({
  id,
  date,
  start,
  durationMinutes: 30,
  label: id,
  source,
  kimaiProjectId: 1,
  kimaiActivityId: 2,
});

describe("applyAbsences", () => {
  const drafts = [
    draft("daily-lun", "2026-11-23", "09:30"),
    draft("daily-mar", "2026-11-24", "09:30"),
    draft("reunion-mar", "2026-11-24", "14:00", "calendar"),
  ];

  it("remplace toutes les entrées du jour par une seule absence de la durée cible, à 09:00", () => {
    const out = applyAbsences(drafts, ["2026-11-24"], settings, week);
    expect(out.map((d) => d.id)).toEqual(["daily-lun", "absence:2026-11-24"]);
    expect(out[1]).toMatchObject({
      date: "2026-11-24",
      start: "09:00",
      durationMinutes: 450,
      label: "Absence",
      source: "absence",
      kimaiProjectId: 10,
      kimaiActivityId: 20,
    });
  });

  it("suit la cible du jour et ignore les absences hors de la semaine affichée", () => {
    const out = applyAbsences([], ["2026-11-25", "2026-12-01"], { ...settings, dailyTargetHours: 7 }, week);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ date: "2026-11-25", durationMinutes: 420 });
    expect(applyAbsences(drafts, [], settings, week)).toBe(drafts);
  });

  it("ne propose pas l'absence en double si elle est déjà dans Kimai", () => {
    const out = applyAbsences([], ["2026-11-24"], settings, week);
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-24T09:00:00+01:00", end: "2026-11-24T16:30:00+01:00", duration: 27000, project: 10, activity: 20, tags: [] },
    ];
    expect(planWeek(out, existing)[0].status).toBe("already_in_kimai");
    expect(planWeek(out, [])[0].status).toBe("to_send");
  });

  it("sans projet ni activité d'absence, l'entrée est à trier", () => {
    const out = applyAbsences([], ["2026-11-24"], { dailyTargetHours: 7.5 }, week);
    expect(planWeek(out, [])[0].status).toBe("unmapped");
  });
});

describe("findDefaultAbsence", () => {
  it("trouve le projet Absence et l'activité Congés/Absences sans tenir compte de la casse ni des accents", () => {
    const ref: Referential = {
      syncedAt: "",
      customers: [],
      projects: [
        { id: 1, name: "[FY27] Paie", customer: 1 },
        { id: 7, name: "INTERNE (transfert de competences, onboarding, recrutement, meeting…)", customer: 1 },
        { id: 8, name: "absence", customer: 1 },
      ],
      activities: [
        { id: 3, name: "Développement", project: null },
        { id: 9, name: "congés/absences", project: null },
      ],
    };
    expect(findDefaultAbsence(ref)).toEqual({ projectId: 8, activityId: 9 });
    expect(findDefaultAbsence({ ...ref, projects: [], activities: [] })).toEqual({});
  });
});
