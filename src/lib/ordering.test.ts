import { describe, expect, it } from "vitest";
import { lacksAssignment, toDefineFirst } from "./ordering";

describe("« À définir » en premier", () => {
  it("sépare les deux groupes en gardant l'ordre de chacun", () => {
    const items = [
      { id: "a", p: 1, a: 2 },
      { id: "b" },
      { id: "c", p: 3, a: 4 },
      { id: "d", p: 5 },
      { id: "e" },
    ].map((x) => ({ id: x.id, kimaiProjectId: x.p, kimaiActivityId: x.a }));
    const { toDefine, rest } = toDefineFirst(items, lacksAssignment);
    expect(toDefine.map((x) => x.id)).toEqual(["b", "d", "e"]);
    expect(rest.map((x) => x.id)).toEqual(["a", "c"]);
  });

  it("lacksAssignment", () => {
    expect(lacksAssignment(undefined)).toBe(true);
    expect(lacksAssignment({ kimaiProjectId: 1 })).toBe(true);
    expect(lacksAssignment({ kimaiProjectId: 1, kimaiActivityId: 2 })).toBe(false);
  });
});
