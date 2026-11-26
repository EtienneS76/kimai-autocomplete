import { describe, expect, it } from "vitest";
import { overlayVisible } from "./minDuration";

describe("overlay de synchronisation", () => {
  it("visible pendant la synchro", () => {
    expect(overlayVisible(true, 0, 10)).toBe(true);
  });
  it("reste au moins 400 ms pour éviter le flash", () => {
    expect(overlayVisible(false, 1000, 1200)).toBe(true);
    expect(overlayVisible(false, 1000, 1450)).toBe(false);
  });
  it("jamais montré : invisible", () => {
    expect(overlayVisible(false, null, 5000)).toBe(false);
  });
});
