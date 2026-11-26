import { describe, expect, it } from "vitest";
import { isNewer, progressPercent, updateButtonLabel } from "./updates";

describe("mises à jour", () => {
  it("compare les versions", () => {
    expect(isNewer("0.1.12", "0.1.9")).toBe(true);
    expect(isNewer("v1.4.0", "1.3.99")).toBe(true);
    expect(isNewer("0.1.9", "0.1.9")).toBe(false);
    expect(isNewer("0.1.8", "0.1.9")).toBe(false);
  });
  it("libellé du bouton", () => {
    expect(updateButtonLabel("0.5.0")).toBe("Mettre à jour · v0.5");
  });
  it("progression du téléchargement", () => {
    expect(progressPercent(50, 200)).toBe(25);
    expect(progressPercent(10, null)).toBe(0);
    expect(progressPercent(300, 200)).toBe(100);
  });
});

describe("modale de mise à jour à l'ouverture", async () => {
  const { shouldAutoShowUpdate } = await import("./updates");
  const base = { version: "0.1.12", ignored: null, today: "2026-11-26", tourOpen: false };
  it("s'affiche pour une nouvelle version", () => {
    expect(shouldAutoShowUpdate(base)).toBe(true);
  });
  it("pas de mise à jour (ou hors ligne) : rien", () => {
    expect(shouldAutoShowUpdate({ ...base, version: null })).toBe(false);
  });
  it("version reportée aujourd'hui : pas réaffichée ; le lendemain ou une autre version : oui", () => {
    const ignored = { version: "0.1.12", date: "2026-11-26" };
    expect(shouldAutoShowUpdate({ ...base, ignored })).toBe(false);
    expect(shouldAutoShowUpdate({ ...base, ignored, today: "2026-11-27" })).toBe(true);
    expect(shouldAutoShowUpdate({ ...base, ignored, version: "0.1.13" })).toBe(true);
  });
  it("jamais pendant le guide de démarrage", () => {
    expect(shouldAutoShowUpdate({ ...base, tourOpen: true })).toBe(false);
  });
});

describe("version affichée à deux chiffres", async () => {
  const { formatVersion, isNewer } = await import("./updates");
  it("0.N.0 → v0.N", () => {
    expect(formatVersion("0.5.0")).toBe("v0.5");
    expect(formatVersion("v0.12.0")).toBe("v0.12");
    expect(formatVersion("0.0.0")).toBe("v0.0");
  });
  it("la comparaison reste en semver (v0.12 plus récente que v0.9)", () => {
    expect(isNewer("0.12.0", "0.9.0")).toBe(true);
    expect(isNewer("0.2.0", "0.1.0")).toBe(true);
  });
});
