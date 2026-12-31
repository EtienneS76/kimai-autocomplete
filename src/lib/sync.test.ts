import { describe, expect, it } from "vitest";
import { planWeek, splitKimaiDate, toPayload, weekRange } from "./sync";
import type { DraftEntry } from "./types";
import type { KimaiTimesheet } from "./kimai";

const daily: DraftEntry = {
  id: "pattern:daily:2026-11-26",
  date: "2026-11-26",
  start: "09:30",
  durationMinutes: 30,
  label: "Daily",
  source: "pattern",
  kimaiProjectId: 3,
  kimaiActivityId: 7,
};

describe("sync", () => {
  it("calcule les bornes de la semaine", () => {
    expect(weekRange(new Date(2026, 10, 23))).toEqual({
      begin: "2026-11-23T00:00:00",
      end: "2026-11-29T23:59:59",
    });
  });

  it("construit le payload Kimai en heure locale avec le tag autofill", () => {
    expect(toPayload(daily)).toEqual({
      begin: "2026-11-26T09:30:00",
      end: "2026-11-26T10:00:00",
      project: 3,
      activity: 7,
      description: "Daily",
      tags: "autofill",
    });
  });

  it("lit la date et l'heure locales d'une entrée Kimai", () => {
    expect(splitKimaiDate("2026-11-26T09:30:00+0100")).toEqual({ date: "2026-11-26", start: "09:30" });
  });

  it("repère les entrées non triées et celles déjà dans Kimai", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-26T09:30:00+0100", end: null, duration: 1800, project: 3, activity: 7, tags: [] },
    ];
    const unmapped: DraftEntry = { ...daily, id: "x", date: "2026-11-27", kimaiProjectId: undefined };
    const fresh: DraftEntry = { ...daily, id: "y", date: "2026-11-25" };
    const plan = planWeek([daily, unmapped, fresh], existing);
    expect(plan.map((p) => p.status)).toEqual(["already_in_kimai", "unmapped", "to_send"]);
    expect(plan[2].payload?.begin).toBe("2026-11-25T09:30:00");
  });

  it("un complément manuel reste à envoyer même si le même projet + activité existe déjà ce jour-là", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-26T09:30:00+0100", end: null, duration: 1800, project: 3, activity: 7, tags: [] },
    ];
    const fill: DraftEntry = { ...daily, id: "manual-fill:abc:0", source: "manual" };
    expect(planWeek([fill], existing)[0].status).toBe("to_send");
  });
});
