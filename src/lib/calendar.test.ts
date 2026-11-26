import { describe, expect, it } from "vitest";
import { mergeConsecutive, parseIcs, type CalendarEvent } from "./calendar";
import {
  calendarDrafts,
  effectiveDuration,
  eventIdFromDraftId,
  findRule,
  overrideFor,
  withIgnoreRule,
  type CalendarRule,
} from "./calendarRules";
import type { DraftEntry } from "./types";

// Les tests tournent en Europe/Paris (voir vitest.config.ts).
const ICS = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Google Inc//Google Calendar 70.9054//EN
BEGIN:VTIMEZONE
TZID:Europe/Paris
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19701025T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19700329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:daily-123@google.com
DTSTART;TZID=Europe/Paris:20260105T093000
DTEND;TZID=Europe/Paris:20260105T100000
RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR
SUMMARY:Daily Squad Produit
END:VEVENT
BEGIN:VEVENT
UID:daily-123@google.com
RECURRENCE-ID;TZID=Europe/Paris:20261127T093000
DTSTART;TZID=Europe/Paris:20261127T110000
DTEND;TZID=Europe/Paris:20261127T113000
SUMMARY:Daily Squad Produit (décalé)
END:VEVENT
BEGIN:VEVENT
UID:refi-1@google.com
DTSTART:20261126T130000Z
DTEND:20261126T140000Z
SUMMARY:Refinement API
END:VEVENT
BEGIN:VEVENT
UID:allday@google.com
DTSTART;VALUE=DATE:20261124
DTEND;VALUE=DATE:20261125
SUMMARY:Anniversaire
END:VEVENT
BEGIN:VEVENT
UID:declined@google.com
DTSTART:20261125T150000Z
DTEND:20261125T160000Z
SUMMARY:Point commercial
ATTENDEE;PARTSTAT=DECLINED:mailto:etienne@example.com
END:VEVENT
BEGIN:VEVENT
UID:free@google.com
DTSTART:20261125T080000Z
DTEND:20261125T083000Z
TRANSP:TRANSPARENT
SUMMARY:Bloc perso
END:VEVENT
BEGIN:VEVENT
UID:other-week@google.com
DTSTART:20261201T090000Z
DTEND:20261201T100000Z
SUMMARY:Rétro
END:VEVENT
END:VCALENDAR`;

const monday = new Date(2026, 10, 23);

describe("parseIcs", () => {
  const events = parseIcs(ICS, monday, { ownerEmail: "Etienne@example.com" });

  it("déplie les réunions récurrentes et applique les exceptions", () => {
    const dailies = events.filter((e) => e.title.startsWith("Daily"));
    expect(dailies.map((e) => `${e.date} ${e.start}`)).toEqual([
      "2026-11-23 09:30",
      "2026-11-24 09:30",
      "2026-11-25 09:30",
      "2026-11-26 09:30",
      "2026-11-27 11:00",
    ]);
    expect(dailies.every((e) => e.durationMinutes === 30)).toBe(true);
  });

  it("convertit les heures UTC en heure locale", () => {
    const refi = events.find((e) => e.title === "Refinement API");
    expect(refi).toMatchObject({ date: "2026-11-26", start: "14:00", durationMinutes: 60 });
  });

  it("ignore journées entières, réunions refusées, créneaux disponibles et autres semaines", () => {
    const titles = events.map((e) => e.title);
    expect(titles).not.toContain("Anniversaire");
    expect(titles).not.toContain("Point commercial");
    expect(titles).not.toContain("Bloc perso");
    expect(titles).not.toContain("Rétro");
    expect(events).toHaveLength(6);
  });
});

describe("calendarDrafts", () => {
  const rules: CalendarRule[] = [
    { id: "1", match: "refinement", isRegex: false, action: "map", kimaiProjectId: 3, kimaiActivityId: 9 },
    { id: "2", match: "^daily", isRegex: true, action: "ignore" },
  ];

  it("trouve la première règle qui correspond", () => {
    expect(findRule(rules, "Refinement API")?.id).toBe("1");
    expect(findRule(rules, "Daily Squad")?.id).toBe("2");
    expect(findRule(rules, "Démo")).toBeUndefined();
  });

  it("applique les règles et laisse un pattern prioritaire sur une réunion qui le chevauche", () => {
    const events = parseIcs(ICS, monday, { ownerEmail: "etienne@example.com" });
    const pattern: DraftEntry = {
      id: "pattern:refinement:2026-11-26",
      date: "2026-11-26",
      start: "14:00",
      durationMinutes: 60,
      label: "Refinement",
      source: "pattern",
    };
    const res = calendarDrafts(events, rules, [pattern], [1, 2, 3, 4, 5]);
    expect(res.ignored).toHaveLength(5);
    expect(res.coveredByPattern.map((e) => e.title)).toEqual(["Refinement API"]);
    expect(res.drafts).toHaveLength(0);

    const res2 = calendarDrafts(events, rules, [], [1, 2, 3, 4, 5]);
    expect(res2.drafts).toHaveLength(1);
    expect(res2.drafts[0]).toMatchObject({ source: "calendar", kimaiProjectId: 3, kimaiActivityId: 9 });
  });

  it("ignore une occurrence précise au cas par cas, sans toucher aux autres", () => {
    const events = parseIcs(ICS, monday, { ownerEmail: "etienne@example.com" });
    const mapOnly = rules.filter((r) => r.action === "map");
    const all = calendarDrafts(events, mapOnly, [], [1, 2, 3, 4, 5]);
    expect(all.drafts.length).toBeGreaterThan(1);

    const target = all.drafts[0];
    const targetEventId = eventIdFromDraftId(target.id)!;
    const res = calendarDrafts(events, mapOnly, [], [1, 2, 3, 4, 5], [targetEventId]);
    expect(res.ignored.map((e) => e.id)).toEqual([targetEventId]);
    expect(res.drafts.map((d) => d.id)).not.toContain(target.id);
    expect(res.drafts).toHaveLength(all.drafts.length - 1);
  });

  it("« Toujours ignorer » ajoute une règle en tête, prioritaire sur « Ranger dans »", () => {
    const next = withIgnoreRule(rules, " Refinement API ", "x");
    expect(next[0]).toEqual({ id: "x", match: "Refinement API", isRegex: false, action: "ignore" });
    expect(findRule(next, "Refinement API")?.action).toBe("ignore");
  });
});

describe("fusion des réunions consécutives", () => {
  const ev = (id: string, date: string, start: string, durationMinutes: number, title = "Daily Squad"): CalendarEvent => ({
    id,
    title,
    date,
    start,
    durationMinutes,
  });

  it("fusionne deux créneaux de 15 min qui se suivent en un bloc de 30 min", () => {
    const merged = mergeConsecutive([
      ev("b", "2026-11-23", "09:45", 15, "daily squad "),
      ev("a", "2026-11-23", "09:30", 15),
    ]);
    expect(merged).toEqual([
      { id: "a", title: "Daily Squad", date: "2026-11-23", start: "09:30", durationMinutes: 30, sourceIds: ["a", "b"] },
    ]);
  });

  it("tolère un écart de 5 min mais pas plus, ni un autre jour ou un autre titre", () => {
    const merged = mergeConsecutive([
      ev("a", "2026-11-23", "09:30", 15),
      ev("b", "2026-11-23", "09:50", 10), // écart 5 min → fusion (09:30 – 10:00)
      ev("c", "2026-11-23", "10:06", 15), // écart 6 min → séparé
      ev("d", "2026-11-24", "09:45", 15), // autre jour
      ev("e", "2026-11-23", "10:00", 15, "Refinement"), // autre titre
    ]);
    expect(merged.map((e) => `${e.id} ${e.date} ${e.start} ${e.durationMinutes}`)).toEqual([
      "a 2026-11-23 09:30 30",
      "e 2026-11-23 10:00 15",
      "c 2026-11-23 10:06 15",
      "d 2026-11-24 09:45 15",
    ]);
  });

  it("ignorer une occurrence fusionnée écarte tout le bloc", () => {
    const merged = mergeConsecutive([ev("a", "2026-11-23", "09:30", 15), ev("b", "2026-11-23", "09:45", 15)]);
    const res = calendarDrafts(merged, [], [], [1, 2, 3, 4, 5], ["b"]);
    expect(res.drafts).toHaveLength(0);
    expect(res.ignored).toHaveLength(1);
  });
});

describe("durée imposée par une règle", () => {
  const event: CalendarEvent = { id: "x", title: "Daily Squad", date: "2026-11-23", start: "09:30", durationMinutes: 15 };

  it("remplace la durée de la réunion dans le brouillon", () => {
    const rule: CalendarRule = { id: "r", match: "daily", isRegex: false, action: "map", kimaiProjectId: 1, kimaiActivityId: 2, durationMinutes: 30 };
    const res = calendarDrafts([event], [rule], [], [1, 2, 3, 4, 5]);
    expect(res.drafts[0]).toMatchObject({ start: "09:30", durationMinutes: 30, kimaiProjectId: 1 });
  });

  it("ne s'applique ni sans valeur, ni à une règle « Ignorer »", () => {
    expect(effectiveDuration(event, { id: "r", match: "daily", isRegex: false, action: "map" })).toBe(15);
    expect(effectiveDuration(event, { id: "r", match: "daily", isRegex: false, action: "ignore", durationMinutes: 30 })).toBe(15);
    expect(effectiveDuration(event, undefined)).toBe(15);
  });
});

describe("affectation d'une réunion précise", () => {
  const ev = (id: string, title: string, start = "10:00"): CalendarEvent => ({ id, title, date: "2026-11-27", start, durationMinutes: 90 });
  const rules: CalendarRule[] = [
    { id: "r", match: "refinement", isRegex: false, action: "map", kimaiProjectId: 1, kimaiActivityId: 2 },
    { id: "i", match: "point", isRegex: false, action: "ignore" },
  ];

  it("l'affectation ponctuelle l'emporte sur la règle, pour cette occurrence seulement", () => {
    const events = [ev("uid-a@2026-11-27T09:00:00.000Z", "Refinement"), ev("uid-b@2026-11-27T13:00:00.000Z", "Refinement", "14:00")];
    const res = calendarDrafts(events, rules, [], [1, 2, 3, 4, 5], [], {
      "uid-a@2026-11-27T09:00:00.000Z": { kimaiProjectId: 7, kimaiActivityId: 8, durationMinutes: 60 },
    });
    expect(res.drafts.map((d) => [d.start, d.kimaiProjectId, d.kimaiActivityId, d.durationMinutes])).toEqual([
      ["10:00", 7, 8, 60],
      ["14:00", 1, 2, 90],
    ]);
  });

  it("s'applique même si une règle « Ignorer » vise le titre, mais pas à une occurrence ignorée cette fois", () => {
    const e = ev("uid-c@x", "Point hebdo");
    const assigned = { "uid-c@x": { kimaiProjectId: 3, kimaiActivityId: 4 } };
    expect(calendarDrafts([e], rules, [], [1, 2, 3, 4, 5], [], assigned).drafts).toHaveLength(1);
    expect(calendarDrafts([e], rules, [], [1, 2, 3, 4, 5], ["uid-c@x"], assigned).ignored).toHaveLength(1);
  });

  it("retrouve l'affectation d'un bloc fusionné par n'importe laquelle de ses occurrences", () => {
    const merged: CalendarEvent = { ...ev("a", "Daily"), sourceIds: ["a", "b"] };
    expect(overrideFor(merged, { b: { kimaiProjectId: 1 } })).toEqual({ kimaiProjectId: 1 });
    expect(overrideFor(merged, {})).toBeUndefined();
  });
});

describe("ordre de priorité des règles", () => {
  it("la règle du haut (la plus récente ajoutée) l'emporte sur les suivantes", () => {
    const old: CalendarRule = { id: "old", match: "daily", isRegex: false, action: "ignore" };
    const recent: CalendarRule = { id: "new", match: "daily squad", isRegex: false, action: "map", kimaiProjectId: 1 };
    expect(findRule([recent, old], "Daily Squad Produit")?.id).toBe("new");
    expect(findRule([old, recent], "Daily Squad Produit")?.id).toBe("old");
  });
});
