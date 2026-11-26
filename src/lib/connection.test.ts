import { describe, expect, it, vi } from "vitest";
import { disconnectSettings, isConfigured } from "./connection";
import { clearCache, githubKey, loadCached, peekCached } from "./weekCache";
import type { Settings } from "./types";

const settings = {
  kimaiUrl: "https://time.exemple.fr",
  kimaiToken: "k-secret",
  githubToken: "ghp_secret",
  calendarIcsUrl: "https://calendar.google.com/calendar/ical/x/private-y/basic.ics",
  calendarOwnerEmail: "moi@exemple.fr",
} as unknown as Settings;

describe("déconnexion d'une source", () => {
  it("GitHub : le token est supprimé, le reste conservé", () => {
    const s = disconnectSettings(settings, "github");
    expect(s.githubToken).toBe("");
    expect(isConfigured(s, "github")).toBe(false);
    expect(s.kimaiToken).toBe("k-secret");
    expect(s.calendarIcsUrl).toBe(settings.calendarIcsUrl);
  });
  it("Agenda : l'adresse iCal est supprimée, l'e-mail gardé", () => {
    const s = disconnectSettings(settings, "agenda");
    expect(s.calendarIcsUrl).toBe("");
    expect(s.calendarOwnerEmail).toBe("moi@exemple.fr");
    expect(isConfigured(s, "agenda")).toBe(false);
  });
  it("Kimai : le token est supprimé, l'URL gardée", () => {
    const s = disconnectSettings(settings, "kimai");
    expect(s.kimaiToken).toBe("");
    expect(s.kimaiUrl).toBe(settings.kimaiUrl);
  });
  it("reconnexion : un nouveau secret rétablit la source", () => {
    const s = { ...disconnectSettings(settings, "github"), githubToken: "ghp_new" };
    expect(isConfigured(s, "github")).toBe(true);
  });
  it("le cache de la source est vidé", async () => {
    const key = githubKey("2026-11-23", settings);
    await loadCached(key, vi.fn().mockResolvedValue({ issues: [] }));
    expect(peekCached(key)).toBeDefined();
    clearCache("github");
    expect(peekCached(key)).toBeUndefined();
  });
});
