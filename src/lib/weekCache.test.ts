import { describe, expect, it, vi } from "vitest";
import { loadCached, peekCached } from "./weekCache";

describe("loadCached", () => {
  it("ne recharge pas une semaine déjà en cache, sauf si on force", async () => {
    const load = vi.fn().mockResolvedValue(42);
    const a = await loadCached("k", load);
    const b = await loadCached("k", load);
    expect(a.data).toBe(42);
    expect(b).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
    await loadCached("k", load, true);
    expect(load).toHaveBeenCalledTimes(2);
    expect(peekCached<number>("k")?.data).toBe(42);
  });
});

describe("libellé de synchronisation", async () => {
  const { syncedLabel } = await import("./weekCache");
  it("heure locale 24 h", () => {
    expect(syncedLabel(new Date(2026, 10, 26, 14, 5))).toBe("Synchronisé à 14:05");
    expect(syncedLabel(new Date(2026, 10, 26, 9, 30))).toBe("Synchronisé à 09:30");
  });
});
