import { describe, expect, it } from "vitest";
import { countLabel } from "./labels";

describe("U-02 workshop count labels", () => {
  it("uses the plural for zero", () => {
    expect(countLabel(0, "point")).toBe("0 points");
    expect(countLabel(0, "idea")).toBe("0 ideas");
    expect(countLabel(0, "vote")).toBe("0 votes");
  });

  it("uses the singular for one", () => {
    expect(countLabel(1, "point")).toBe("1 point");
    expect(countLabel(1, "idea")).toBe("1 idea");
    expect(countLabel(1, "vote")).toBe("1 vote");
  });

  it("uses the plural for two", () => {
    expect(countLabel(2, "point")).toBe("2 points");
    expect(countLabel(2, "idea")).toBe("2 ideas");
    expect(countLabel(2, "vote")).toBe("2 votes");
  });
});
