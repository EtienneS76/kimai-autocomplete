import { describe, expect, it } from "vitest";
import { syncButtonLabels } from "./syncButton";

describe("bouton Synchroniser", () => {
  it("libellés au repos et pendant la synchro (les deux réservent leur largeur)", () => {
    expect(syncButtonLabels()).toEqual({ idle: "Synchroniser", busy: "Synchronisation…" });
    expect(syncButtonLabels("Rafraîchir").idle).toBe("Rafraîchir");
  });
});
