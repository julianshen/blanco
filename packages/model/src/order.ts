import type { Id, OrderKey } from "./scene";

/** [draft] Pure key-generation outcome; invalid bounds are distinct from an empty gap. */
export type KeyBetweenResult =
  | { readonly ok: true; readonly value: OrderKey }
  | { readonly ok: false; readonly reason: "invalid-bound" | "no-gap" };

/** ASCII keys with stable-id tie-breaking, without locale collation. [arch p5] */
export function compareOrder(
  a: { readonly order: string; readonly id: Id },
  b: { readonly order: string; readonly id: Id },
): number {
  const left = a.order === b.order ? a.id : a.order;
  const right = a.order === b.order ? b.id : b.order;
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Sibling paint order: sections render behind non-section siblings, then compareOrder. */
export function comparePaintOrder(
  a: { readonly type: string; readonly order: string; readonly id: Id },
  b: { readonly type: string; readonly order: string; readonly id: Id },
): number {
  const aSection = a.type === "core.section" ? 0 : 1;
  const bSection = b.type === "core.section" ? 0 : 1;
  return aSection - bSection || compareOrder(a, b);
}

/** Provisional R-11 alphabet; length limits belong to authoritative rebalancing. */
export function isOrderKey(value: string): boolean {
  return value.length > 0 && !/[^0-9a-z]/.test(value) && !value.endsWith("0");
}

function prefixRank(bound: string, length: number): bigint {
  let rank = 0n;
  for (let i = 0; i < length; i++) {
    const char = bound[i];
    rank = rank * 36n + BigInt(char === undefined ? 0 : parseInt(char, 36));
  }
  return rank;
}

/**
 * Shortest valid fractional key under R-11. [draft] At the shortest length, choose the
 * midpoint of admissible ranks (round down); if it ends in zero choose the lower neighbor
 * when available. The empty interval's initial key is explicitly h. No length cap is imposed:
 * callers request authoritative rebalance when the generated key exceeds 32 characters.
 */
export function keyBetween(lo: OrderKey | null, hi: OrderKey | null): KeyBetweenResult {
  if ((lo !== null && !isOrderKey(lo)) || (hi !== null && !isOrderKey(hi)))
    return { ok: false, reason: "invalid-bound" };
  if (lo !== null && hi !== null && lo >= hi) return { ok: false, reason: "no-gap" };
  if (lo === null && hi === null) return { ok: true, value: "h" };
  let capacity = 1n;
  for (let length = 1; ; length++) {
    capacity *= 36n;
    let minimum = lo === null ? 0n : prefixRank(lo, length) + (lo.length >= length ? 1n : 0n);
    let maximum =
      hi === null ? capacity - 1n : prefixRank(hi, length) - (hi.length <= length ? 1n : 0n);
    if (minimum % 36n === 0n) minimum++;
    if (maximum % 36n === 0n) maximum--;
    if (minimum > maximum) continue;
    let middle = (minimum + maximum) / 2n;
    if (middle % 36n === 0n) middle = middle > minimum ? middle - 1n : middle + 1n;
    return { ok: true, value: middle.toString(36).padStart(length, "0") };
  }
}
