import { describe, expect, it } from "vitest";
import { plural } from "./plural";

describe("plural", () => {
  it("accorde au pluriel à partir de 2", () => {
    expect(plural(0, "issue", "issues")).toBe("0 issue");
    expect(plural(1, "réunion importée", "réunions importées")).toBe("1 réunion importée");
    expect(plural(3, "thème GitHub", "thèmes GitHub")).toBe("3 thèmes GitHub");
  });
});
