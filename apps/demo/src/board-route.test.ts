import { expect, it } from "vitest";
import { boardIdFromHash, boardLink } from "./board-route";

it("D-03: board hashes round-trip escaped IDs and ignore malformed or empty hashes", () => {
  const key = "board / 新 #";
  expect(boardIdFromHash(boardLink(key))).toBe(key);
  expect(boardIdFromHash("#")).toBeNull();
  expect(boardIdFromHash("#board/")).toBeNull();
  expect(boardIdFromHash("#board/%GG")).toBeNull();
});
