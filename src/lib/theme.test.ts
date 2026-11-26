import { describe, expect, it } from "vitest";
import { nextAppearance, resolveTheme } from "./theme";

describe("thème", () => {
  it("Auto suit le système, Clair / Sombre s'imposent", () => {
    expect(resolveTheme("auto", true)).toBe("dark");
    expect(resolveTheme("auto", false)).toBe("light");
    expect(resolveTheme(undefined, true)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("le bouton du menu fait tourner Auto → Jour → Nuit → Auto", () => {
    expect(nextAppearance(undefined)).toBe("light");
    expect(nextAppearance("auto")).toBe("light");
    expect(nextAppearance("light")).toBe("dark");
    expect(nextAppearance("dark")).toBe("auto");
  });
});
