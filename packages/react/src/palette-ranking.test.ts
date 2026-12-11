import { expect, it } from "vitest";
import { paletteResults } from "./palette-ranking";

it("X-02: exact and prefix precede subsequences, aliases match, unavailable commands stay hidden and board search stays last", () => {
  const rows = [
    { label: "Align centre", available: true },
    { label: "Line", available: true },
    { label: "Line style", available: true },
    { label: "Sticky", aliases: ["note"], available: true },
    { label: "Line width", available: false },
  ];
  expect(paletteResults(rows, "LiNe").map((row) => row.label)).toEqual([
    "Line",
    "Line style",
    "Align centre",
    "Search board for 'LiNe'",
  ]);
  expect(paletteResults(rows, "note")[0]?.label).toBe("Sticky");
  expect(paletteResults(rows, "zzz").map((row) => row.label)).toEqual(["Search board for 'zzz'"]);
});
