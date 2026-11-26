import { describe, expect, it } from "vitest";
import { busyFrom } from "./weekPlan";
import type { KimaiTimesheet } from "./kimai";
import type { DraftEntry } from "./types";

describe("temps occupé (pour la répartition GitHub)", () => {
  const daily: DraftEntry = {
    id: "calendar:daily",
    date: "2026-11-02",
    start: "09:30",
    durationMinutes: 30,
    label: "Daily",
    source: "calendar",
    kimaiProjectId: 427,
    kimaiActivityId: 5,
  };
  it("une réunion déjà saisie dans Kimai n'est pas comptée deux fois", () => {
    const existing: KimaiTimesheet[] = [
      { id: 1, begin: "2026-11-02T09:30:00+0100", end: "2026-11-02T10:00:00+0100", duration: 1800, project: 427, activity: 5, tags: [] },
    ];
    const busy = busyFrom(existing, [daily]);
    expect(busy.reduce((s, b) => s + b.durationMinutes, 0)).toBe(30);
  });
  it("une réunion pas encore dans Kimai compte", () => {
    expect(busyFrom([], [daily]).reduce((s, b) => s + b.durationMinutes, 0)).toBe(30);
  });
});
