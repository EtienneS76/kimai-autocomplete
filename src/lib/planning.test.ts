import { describe, expect, it } from "vitest";
import {
  applyEntryOverrides,
  assignmentTarget,
  missingFields,
  shouldChainToActivity,
} from "./planning";
import { planWeek } from "./sync";
import type { DraftEntry } from "./types";

const draft = (o: Partial<DraftEntry>): DraftEntry => ({
  id: "pattern:p1:2026-11-24",
  date: "2026-11-24",
  start: "09:30",
  durationMinutes: 30,
  label: "Daily",
  source: "pattern",
  ...o,
});

describe("affectation depuis le Planning", () => {
  it("range le choix au bon endroit selon la source", () => {
    expect(assignmentTarget(draft({ id: "calendar:uid@2026-11-24T09:30", source: "calendar" }))).toEqual({
      kind: "calendar",
      eventId: "uid@2026-11-24T09:30",
    });
    expect(assignmentTarget(draft({ id: "github:2026-11-24:API:0", source: "github" }))).toEqual({
      kind: "github-project",
      project: "API",
    });
    expect(assignmentTarget(draft({ id: "github:2026-11-24:issue:acme/app#12:1", source: "github" }))).toEqual({
      kind: "issue",
      ref: "acme/app#12",
    });
    expect(assignmentTarget(draft({ id: "github:2026-11-24:a-definir:0", source: "github" }))).toEqual({
      kind: "entry",
      id: "github:2026-11-24:a-definir:0",
    });
    expect(assignmentTarget(draft({}))).toEqual({ kind: "entry", id: "pattern:p1:2026-11-24" });
  });

  it("applique les affectations d'entrée", () => {
    const out = applyEntryOverrides([draft({}), draft({ id: "x" })], {
      "pattern:p1:2026-11-24": { kimaiProjectId: 3, kimaiActivityId: 4 },
    });
    expect(out[0]).toMatchObject({ kimaiProjectId: 3, kimaiActivityId: 4 });
    expect(out[1].kimaiProjectId).toBeUndefined();
  });

  it("partage l'affectation entre les fragments d'un complément", () => {
    const out = applyEntryOverrides(
      [draft({ id: "manual-fill:abc:0", source: "manual" }), draft({ id: "manual-fill:abc:1", source: "manual" })],
      { "manual-fill:abc": { kimaiProjectId: 3, kimaiActivityId: 4 } },
    );
    expect(out.every((entry) => entry.kimaiProjectId === 3 && entry.kimaiActivityId === 4)).toBe(true);
    expect(assignmentTarget(out[0])).toEqual({ kind: "entry", id: "manual-fill:abc" });
  });

  it("enchaîne vers la modale activité après un projet sans activité valable", () => {
    expect(shouldChainToActivity(5, undefined)).toBe(true);
    expect(shouldChainToActivity(5, 7)).toBe(false);
    expect(shouldChainToActivity(undefined, undefined)).toBe(false);
  });
});

describe("journée complète", async () => {
  const { isDayComplete, minutesBySource } = await import("./planning");
  it("cible atteinte et rien d'incomplet", () => {
    expect(isDayComplete(450, 450, 0)).toBe(true);
    expect(isDayComplete(480, 450, 0)).toBe(true);
  });
  it("incomplète si cible non atteinte ou entrée à compléter", () => {
    expect(isDayComplete(420, 450, 0)).toBe(false);
    expect(isDayComplete(450, 450, 1)).toBe(false);
    expect(isDayComplete(0, 0, 0)).toBe(false);
  });
  it("minutes par source, dans l'ordre demandé", () => {
    expect(
      minutesBySource(
        [
          { source: "github", minutes: 60 },
          { source: "kimai", minutes: 30 },
          { source: "github", minutes: 15 },
        ],
        ["kimai", "calendar", "github"] as const,
      ),
    ).toEqual([
      { source: "kimai", minutes: 30 },
      { source: "github", minutes: 75 },
    ]);
  });
});

describe("navigation depuis le récap du Planning", async () => {
  const { planNavigation, editableInPlanning } = await import("./planning");
  it("GitHub → Rapport, jour et paquet", () => {
    expect(planNavigation({ id: "github:2026-11-24:API:1", date: "2026-11-24", source: "github" })).toEqual({
      page: "github",
      date: "2026-11-24",
      bucket: "API",
    });
    expect(planNavigation({ id: "github:2026-11-24:issue:o/r#12:0", date: "2026-11-24", source: "github" })).toMatchObject({
      bucket: "issue:o/r#12",
    });
  });
  it("Agenda → réunion", () => {
    expect(planNavigation({ id: "calendar:uid@2026-11-24T09:30", date: "2026-11-24", source: "calendar" })).toEqual({
      page: "agenda",
      date: "2026-11-24",
      eventId: "uid@2026-11-24T09:30",
    });
  });
  it("patterns / absences restent éditables ici", () => {
    expect(planNavigation({ id: "pattern:p:2026-11-24", date: "2026-11-24", source: "pattern" })).toBeNull();
    expect(editableInPlanning("pattern")).toBe(true);
    expect(editableInPlanning("github")).toBe(false);
    expect(editableInPlanning("calendar")).toBe(false);
  });
});

describe("barre de temps : Kimai / renseigné / à définir / reste", async () => {
  const { dayMeter } = await import("./planning");
  it("quatre segments dont la somme fait la cible", () => {
    const m = dayMeter(120, 150, 60, 450);
    expect(m.remaining).toBe(120);
    expect(m.recordedPct + m.pendingPct + m.toDefinePct + m.remainingPct).toBeCloseTo(100, 1);
    expect(m.complete).toBe(false);
  });
  it("« Complet » seulement sans « À définir »", () => {
    expect(dayMeter(200, 250, 0, 450).complete).toBe(true);
    expect(dayMeter(200, 200, 50, 450).complete).toBe(false);
  });
  it("au-delà de la cible : pas de reste ni de dépassement visuel", () => {
    const m = dayMeter(300, 240, 0, 450);
    expect(m.remaining).toBe(0);
    expect(m.over).toBe(90);
    expect(m.recordedPct + m.pendingPct + m.toDefinePct).toBeCloseTo(100, 1);
  });
  it("journée vide : tout reste à couvrir", () => {
    expect(dayMeter(0, 0, 0, 450).remainingPct).toBe(100);
  });
});

describe("récapitulatif avant envoi", async () => {
  const { reviewSummary } = await import("./planning");
  it("regroupe par jour, sépare envoyables et incomplètes (exclues de l'envoi)", () => {
    const plan = planWeek(
      [
        draft({ id: "a", date: "2026-11-25", start: "14:00", kimaiProjectId: 1, kimaiActivityId: 2 }),
        draft({ id: "b", date: "2026-11-24", start: "10:00", kimaiProjectId: 1, kimaiActivityId: 2, durationMinutes: 60 }),
        draft({ id: "c", date: "2026-11-24", start: "09:00" }),
      ],
      [],
    );
    const r = reviewSummary(plan);
    expect(r.days.map((d) => d.date)).toEqual(["2026-11-24", "2026-11-25"]);
    expect(r.sendable.map((p) => p.entry.id).sort()).toEqual(["a", "b"]);
    expect(r.incomplete.map((p) => p.entry.id)).toEqual(["c"]);
    expect(r.sendableMinutes).toBe(90);
    expect(r.sendable.every((p) => p.payload)).toBe(true);
  });
});

describe("champs manquants", () => {
  it("missingFields", () => {
    expect(missingFields({ kimaiProjectId: 1, kimaiActivityId: 2 })).toEqual([]);
    expect(missingFields({})).toEqual(["project", "activity"]);
  });
});

describe("filtres par journée", async () => {
  const { filterDayCards, toggleDayFilter, cardState } = await import("./planning");
  const cards = [
    { id: "k", source: "kimai", missing: [] },
    { id: "ok", source: "github", missing: [] },
    { id: "todo", source: "calendar", missing: ["project"] },
    { id: "p", source: "pattern", missing: [] },
  ];
  it("état d'une carte", () => {
    expect(cards.map(cardState)).toEqual(["recorded", "pending", "todefine", "pending"]);
  });
  it("filtre « Renseigné », « À définir », « Kimai » ou rien", () => {
    expect(filterDayCards(cards, "pending").map((c) => c.id)).toEqual(["ok", "p"]);
    expect(filterDayCards(cards, "todefine").map((c) => c.id)).toEqual(["todo"]);
    expect(filterDayCards(cards, "recorded").map((c) => c.id)).toEqual(["k"]);
    expect(filterDayCards(cards, null)).toHaveLength(4);
  });
  it("bascule : un seul filtre actif, reclic = retiré", () => {
    expect(toggleDayFilter(null, "pending")).toBe("pending");
    expect(toggleDayFilter("pending", "pending")).toBeNull();
    expect(toggleDayFilter("pending", "todefine")).toBe("todefine");
  });
});

describe("voile « Complété »", async () => {
  const { shouldVeil } = await import("./planning");
  it("pas de voile sur une journée d'absence", () => {
    expect(shouldVeil(true, true, false)).toBe(false);
  });
  it("voile sur une journée complète non absente, retiré par « Modifier »", () => {
    expect(shouldVeil(true, false, false)).toBe(true);
    expect(shouldVeil(true, false, true)).toBe(false);
    expect(shouldVeil(false, false, false)).toBe(false);
  });
});

describe("sources masquées", async () => {
  const { hideSources, sourceFilterOf } = await import("./planning");
  const cards = [{ source: "github" }, { source: "calendar" }, { source: "kimai" }, { source: "absence" }, { source: "pattern" }];
  it("absences et patterns vont ensemble", () => {
    expect(sourceFilterOf("absence")).toBe("pattern");
    expect(sourceFilterOf("manual")).toBe("pattern");
  });
  it("retire seulement les sources masquées", () => {
    expect(hideSources(cards, []).length).toBe(5);
    expect(hideSources(cards, ["github", "pattern"]).map((c) => c.source)).toEqual(["calendar", "kimai"]);
  });
});

describe("envoi par jours sélectionnés", async () => {
  const { sendableDays, planForDays, reviewSummary } = await import("./planning");
  const plan = planWeek(
    [
      draft({ id: "a", date: "2026-11-24", kimaiProjectId: 1, kimaiActivityId: 2 }),
      draft({ id: "b", date: "2026-11-25", kimaiProjectId: 1, kimaiActivityId: 2, start: "10:00" }),
      draft({ id: "c", date: "2026-11-26" }),
    ],
    [],
  );
  it("seuls les jours avec une entrée envoyable sont cochables", () => {
    expect(sendableDays(plan)).toEqual(["2026-11-24", "2026-11-25"]);
  });
  it("un jour décoché n'apparaît ni dans le compte ni dans la liste d'envoi", () => {
    const kept = planForDays(plan, ["2026-11-24"]);
    const r = reviewSummary(kept);
    expect(r.sendable.map((p) => p.entry.id)).toEqual(["b"]);
    expect(r.days.map((d) => d.date)).not.toContain("2026-11-24");
  });
  it("sans exclusion : tout le plan", () => {
    expect(planForDays(plan, [])).toBe(plan);
  });
});

describe("voile : Complété ou Renseigné sur Kimai", async () => {
  const { dayVeil } = await import("./planning");
  const base = { target: 450, absent: false, unlocked: false };
  it("tout dans Kimai → « kimai », même absent ; rouvert → plus de voile", () => {
    expect(dayVeil({ ...base, recorded: 450, pending: 0, toDefine: 0 })).toBe("kimai");
    expect(dayVeil({ ...base, recorded: 450, pending: 0, toDefine: 0, absent: true })).toBe("kimai");
    expect(dayVeil({ ...base, recorded: 450, pending: 0, toDefine: 0, unlocked: true })).toBeNull();
  });
  it("complet mais à envoyer (même en partie) → « complete »", () => {
    expect(dayVeil({ ...base, recorded: 0, pending: 450, toDefine: 0 })).toBe("complete");
    expect(dayVeil({ ...base, recorded: 200, pending: 250, toDefine: 0 })).toBe("complete");
  });
  it("incomplet, à définir, absent ou rouvert → pas de voile « Complété »", () => {
    expect(dayVeil({ ...base, recorded: 0, pending: 300, toDefine: 0 })).toBeNull();
    expect(dayVeil({ ...base, recorded: 0, pending: 400, toDefine: 50 })).toBeNull();
    expect(dayVeil({ ...base, recorded: 0, pending: 450, toDefine: 0, absent: true })).toBeNull();
    expect(dayVeil({ ...base, recorded: 0, pending: 450, toDefine: 0, unlocked: true })).toBeNull();
  });
});

describe("sélection des jours à envoyer (mémorisée par semaine)", async () => {
  const { isDayChecked, toggleAllDays } = await import("./planning");
  const sendable = ["2026-11-23", "2026-11-24"];
  it("coché par défaut, même pour des jours arrivés tard (données chargées après)", () => {
    expect(isDayChecked("2026-11-23", sendable, {})).toBe(true);
    expect(isDayChecked("2026-11-25", ["2026-11-25"], { "2026-11-23": false })).toBe(true);
  });
  it("un jour décoché reste décoché ; un jour non envoyable n'est jamais coché", () => {
    expect(isDayChecked("2026-11-23", sendable, { "2026-11-23": false })).toBe(false);
    expect(isDayChecked("2026-11-26", sendable, {})).toBe(false);
  });
  it("« Tous les jours » coche tout si un jour est décoché, sinon décoche tout", () => {
    const all = toggleAllDays(sendable, { "2026-11-23": false });
    expect(sendable.every((d) => isDayChecked(d, sendable, all))).toBe(true);
    const none = toggleAllDays(sendable, all);
    expect(sendable.some((d) => isDayChecked(d, sendable, none))).toBe(false);
  });
});

describe("couleurs du calendrier de semaines", async () => {
  const { dayStatus, weekComplete } = await import("./planning");
  it("vert si Kimai couvre la cible, bleu si complet mais à envoyer, jaune s'il reste à définir", () => {
    expect(dayStatus(450, 0, 0, 450)).toBe("kimai");
    expect(dayStatus(200, 250, 0, 450)).toBe("pending");
    expect(dayStatus(0, 400, 50, 450)).toBe("todefine");
    expect(dayStatus(120, 0, 0, 450)).toBe("partial");
    expect(dayStatus(0, 0, 0, 450)).toBeUndefined();
  });
  it("semaine complète seulement si tous les jours sont dans Kimai", () => {
    expect(weekComplete(["kimai", "kimai"])).toBe(true);
    expect(weekComplete(["kimai", "pending"])).toBe(false);
    expect(weekComplete([])).toBe(false);
  });
});

describe("état et synthèse d'une semaine", async () => {
  const { weekStatus, weekSummary } = await import("./planning");
  it("priorité jaune > bleu > vert", () => {
    expect(weekStatus(["kimai", "kimai", "kimai"])).toBe("kimai");
    expect(weekStatus(["kimai", "pending", "kimai"])).toBe("pending");
    expect(weekStatus(["kimai", "pending", "todefine"])).toBe("todefine");
    expect(weekStatus(["kimai", undefined])).toBe("todefine");
    expect(weekStatus([undefined, undefined])).toBeUndefined();
  });
  it("synthèse au survol", () => {
    expect(weekSummary(["kimai", "kimai", "kimai", "pending", "todefine"])).toBe("3 j sur Kimai · 1 j à envoyer · 1 j à définir");
    expect(weekSummary(["kimai", "partial"])).toBe("1 j sur Kimai · 1 j incomplet");
  });
});
