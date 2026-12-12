// @vitest-environment jsdom
import { expect, it } from "vitest";
import { createBoardGrid } from "./grid-preferences";

it("X-07: the first legacy choice migrates once and mounted editors retain independent options", () => {
  localStorage.clear();
  const legacy = { mode: "dots", snap: true, wheel: "mouse" };
  const first = createBoardGrid(legacy);
  expect(first.read().wheel).toBe("mouse");
  const second = createBoardGrid({ ...legacy, wheel: "trackpad" });
  expect(second.read().wheel).toBe("mouse");
  second.set({ ...second.read(), wheel: "trackpad" });
  expect(first.read().wheel).toBe("mouse");
  expect(createBoardGrid(legacy).read().wheel).toBe("trackpad");
});
