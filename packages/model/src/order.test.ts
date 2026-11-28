import { describe, expect, it } from "vitest";
import { compareOrder, isOrderKey, keyBetween } from "./order";

describe("order keys", () => {
  it("R-11: accepts only nonempty lowercase base36 keys not ending in zero", () => {
    for (const key of ["h", "01", "a0z", "9"]) expect(isOrderKey(key)).toBe(true);
    for (const key of ["", "0", "a0", "Z", "a/", "é", "h\n", "h\r", "h\u2028"])
      expect(isOrderKey(key)).toBe(false);
  });
  it.each([
    [null, null, "h"],
    ["a", "b", "ai"],
    ["h", null, "q"],
    [null, "1", "0i"],
    ["a", "a1", "a0i"],
    ["a", "c", "b"],
    ["z", null, "zi"],
  ])("R-11: shortest midpoint key between %s and %s is %s", (lo, hi, expected) => {
    expect(keyBetween(lo, hi)).toEqual({ ok: true, value: expected });
  });
  it("R-11: rejects equal, reversed and invalid bounds explicitly", () => {
    expect(keyBetween("h", "h")).toEqual({ ok: false, reason: "no-gap" });
    expect(keyBetween("z", "a")).toEqual({ ok: false, reason: "no-gap" });
    expect(keyBetween("a0", null)).toEqual({ ok: false, reason: "invalid-bound" });
  });
  it("arch p5: compares raw keys and tie-breaking ids bytewise", () => {
    expect(compareOrder({ order: "a", id: "x" }, { order: "B", id: "x" })).toBe(1);
    expect(compareOrder({ order: "h", id: "a" }, { order: "h", id: "B" })).toBe(1);
    expect(compareOrder({ order: "h", id: "x" }, { order: "h", id: "x" })).toBe(0);
  });
  it("R-11: 2000 seeded insertions stay valid and strictly sorted", () => {
    let seed = 73421;
    const keys: string[] = [];
    for (let i = 0; i < 2000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const position = seed % (keys.length + 1);
      const lo = keys[position - 1] ?? null;
      const hi = keys[position] ?? null;
      const result = keyBetween(lo, hi);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("Expected an insertion gap");
      expect(isOrderKey(result.value)).toBe(true);
      expect(lo === null || lo < result.value).toBe(true);
      expect(hi === null || result.value < hi).toBe(true);
      keys.splice(position, 0, result.value);
    }
    expect(keys.every((key, i) => i === 0 || keys[i - 1]! < key)).toBe(true);
  });
  it("R-11: no shorter valid key exists for gaps in a hand-enumerated alphabet sample", () => {
    const digits = "0123456789abcdefghijklmnopqrstuvwxyz";
    const candidates = Array.from(digits).filter(isOrderKey);
    const bounds = [null, "01", "a", "a1", "b", "z"];
    for (const lo of bounds)
      for (const hi of bounds) {
        if (lo !== null && hi !== null && lo >= hi) continue;
        const result = keyBetween(lo, hi);
        if (!result.ok) throw new Error("Expected a key");
        for (const key of candidates) {
          if ((lo === null || key > lo) && (hi === null || key < hi))
            expect(result.value.length).toBeLessThanOrEqual(key.length);
        }
      }
  });
});
