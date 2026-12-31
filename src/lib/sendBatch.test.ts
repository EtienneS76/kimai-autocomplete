import { describe, expect, it } from "vitest";
import { buildSendBatch, fragmentedInKimai, mergedFragment, overDailyLimit } from "./sendBatch";
import { planWeek } from "./sync";
import type { DraftEntry } from "./types";
import type { KimaiTimesheet } from "./kimai";

const d = (o: Partial<DraftEntry>): DraftEntry => ({
  id: Math.random().toString(36),
  date: "2026-11-23",
  start: "09:00",
  durationMinutes: 30,
  label: "x",
  source: "github",
  kimaiProjectId: 1,
  kimaiActivityId: 2,
  ...o,
});

describe("envoi regroupé vers Kimai", () => {
  const drafts = [
    d({ id: "daily", start: "09:30", label: "Daily", source: "calendar", kimaiProjectId: 9, kimaiActivityId: 5 }),
    d({ id: "a", start: "09:00", durationMinutes: 30, label: "#1 A" }),
    d({ id: "b", start: "10:00", durationMinutes: 90, label: "#2 B" }),
    d({ id: "c", start: "14:00", durationMinutes: 60, label: "#1 A" }),
    d({ id: "next", date: "2026-11-24", start: "09:00", durationMinutes: 60, label: "#3" }),
  ];

  it("description en sections Commits / Reviews, libellés sans détail après", () => {
    const sectioned = [
      d({ id: "g1", start: "09:00", durationMinutes: 60, label: "#1 A", details: [{ section: "Commits", text: "#1 A" }] }),
      d({ id: "g2", start: "10:00", durationMinutes: 30, label: "#2 B", details: [{ section: "Reviews", text: "#2 B" }, { section: "Commits", text: "#1 A" }] }),
      d({ id: "m", start: "11:00", durationMinutes: 30, label: "Daily", source: "calendar" }),
    ];
    const [entry] = buildSendBatch(planWeek(sectioned, []), { includeDetail: true });
    expect(entry.payload.description).toBe("Commits\n  #1 A\nReviews\n  #2 B\nDaily");
  });

  it("une entrée déjà dans Kimai dont la description change est mise à jour, sans recréation", () => {
    const existing: KimaiTimesheet[] = [
      { id: 42, begin: "2026-11-23T09:00:00+0100", end: "2026-11-23T16:30:00+0100", duration: 27000, project: 1, activity: 2, description: "", tags: [] },
    ];
    const drafts = [d({ id: "g1", start: "09:00", durationMinutes: 450, label: "#1 A", details: [{ section: "Commits", text: "#1 A" }] })];
    const batch = buildSendBatch(planWeek(drafts, existing), { includeDetail: true, existing });
    expect(batch).toHaveLength(1);
    expect(batch[0]).toMatchObject({ updateId: 42 });
    expect(batch[0].payload.description).toBe("Commits\n  #1 A");
  });

  it("une entrée déjà dans Kimai avec la même description n'est pas renvoyée", () => {
    const existing: KimaiTimesheet[] = [
      { id: 42, begin: "2026-11-23T09:00:00+0100", end: "2026-11-23T16:30:00+0100", duration: 27000, project: 1, activity: 2, description: "Commits\n  #1 A", tags: [] },
    ];
    const drafts = [d({ id: "g1", start: "09:00", durationMinutes: 450, label: "#1 A", details: [{ section: "Commits", text: "#1 A" }] })];
    expect(buildSendBatch(planWeek(drafts, existing), { includeDetail: true, existing })).toEqual([]);
  });

  it("une entrée par jour + projet + activité, durées additionnées, sans chevauchement", () => {
    const batch = buildSendBatch(planWeek(drafts, []));
    expect(batch.map((b) => `${b.date} ${b.kimaiProjectId}/${b.kimaiActivityId} ${b.start} ${b.durationMinutes}`)).toEqual([
      "2026-11-23 1/2 09:00 180",
      "2026-11-23 9/5 12:00 30",
      "2026-11-24 1/2 09:00 60",
    ]);
    expect(batch[0].payload).toMatchObject({ begin: "2026-11-23T09:00:00", end: "2026-11-23T12:00:00" });
    expect(batch[0].entryIds.sort()).toEqual(["a", "b", "c"]);
  });

  it("description vide par défaut (une seule ligne dans la vue hebdo de Kimai), détail en option", () => {
    expect(buildSendBatch(planWeek(drafts, []))[0].payload.description).toBe("");
    expect(buildSendBatch(planWeek(drafts, []), { includeDetail: true })[0].payload.description).toBe("#1 A · #2 B");
  });

  it("idempotence : rien n'est renvoyé si Kimai a déjà ce jour + projet + activité", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-23T09:00:00+0100", end: "2026-11-23T12:00:00+0100", duration: 10800, project: 1, activity: 2, tags: [] },
    ];
    const plan = planWeek(drafts, existing);
    expect(plan.filter((p) => p.status === "already_in_kimai").map((p) => p.entry.id).sort()).toEqual(["a", "b", "c"]);
    const batch = buildSendBatch(plan);
    expect(batch.map((b) => b.key)).toEqual(["2026-11-23|9|5", "2026-11-24|1|2"]);
  });

  it("le récapitulatif affiche exactement ce qui est envoyé (payload)", () => {
    const batch = buildSendBatch(planWeek(drafts, []));
    for (const b of batch) {
      expect(b.payload.begin.slice(0, 10)).toBe(b.date);
      expect(b.payload.begin.slice(11, 16)).toBe(b.start);
      expect(b.payload.project).toBe(b.kimaiProjectId);
    }
  });

  it("diagnostic : lignes fragmentées déjà dans Kimai", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-23T09:00:00+0100", end: null, duration: 1800, project: 1, activity: 2, tags: [] },
      { id: 2, begin: "2026-11-23T10:00:00+0100", end: null, duration: 1800, project: 1, activity: 2, tags: [] },
      { id: 3, begin: "2026-11-24T10:00:00+0100", end: null, duration: 1800, project: 1, activity: 2, tags: [] },
    ];
    expect(fragmentedInKimai(existing)).toEqual([{ date: "2026-11-23", project: 1, activity: 2, count: 2 }]);
  });

  it("signale un jour dont le total (déjà dans Kimai + nouvelles entrées) dépasse la cible", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-23T09:00:00+0100", end: null, duration: 5 * 3600, project: 9, activity: 9, tags: [] },
    ];
    const batch = buildSendBatch(planWeek([d({ id: "n", start: "15:00", durationMinutes: 180, label: "X" })], existing));
    expect(overDailyLimit(batch, existing, 450)).toEqual([{ date: "2026-11-23", total: 300 + 180 }]);
    expect(overDailyLimit(batch, existing, 480)).toEqual([]);
  });

  it("un dépassement déjà présent dans Kimai ne bloque pas une simple mise à jour de description", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-23T09:00:00+0100", end: null, duration: 9 * 3600, project: 1, activity: 2, description: "", tags: [] },
    ];
    const batch = buildSendBatch(planWeek([d({ id: "g", start: "09:00", durationMinutes: 30, label: "X", details: [{ section: "Commits", text: "X" }] })], existing), {
      includeDetail: true,
      existing,
    });
    expect(batch.every((b) => b.updateId !== undefined)).toBe(true);
    expect(overDailyLimit(batch, existing, 450)).toEqual([]);
  });

  it("regroupe des lignes fragmentées : première heure, durée totale, descriptions uniques", () => {
    const group: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-23T10:00:00+0100", end: null, duration: 1800, project: 9, activity: 9, description: "B", tags: [] },
      { id: 2, begin: "2026-11-23T09:00:00+0100", end: null, duration: 3600, project: 9, activity: 9, description: "A", tags: [] },
      { id: 3, begin: "2026-11-23T11:00:00+0100", end: null, duration: 1800, project: 9, activity: 9, description: "A", tags: [] },
    ];
    expect(mergedFragment(group)).toMatchObject({ begin: "2026-11-23T09:00:00", end: "2026-11-23T11:00:00", description: "A\nB" });
  });
});
