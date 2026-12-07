import { expect, it } from "vitest";
import { sectionDisplayTitle, UNTITLED_SECTION } from "./scene";

it("R-29: whitespace-only section titles use the default and named titles trim their edges", () => {
  expect(sectionDisplayTitle("   ")).toBe(UNTITLED_SECTION);
  expect(sectionDisplayTitle("  Sprint  planning  ")).toBe("Sprint  planning");
});
