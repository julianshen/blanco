import type { Id, TextAddress, TextKey } from "./scene";

function segment(value: string): string {
  if (value.length === 0 || value.includes("/"))
    throw new RangeError("Text key segments must be nonempty and slash-free");
  return value;
}

/** Portable field/part key. [draft] Invalid segments throw RangeError, never escape. */
export function textKey(address: TextAddress): TextKey {
  const field = segment(address.field);
  return "nodeId" in address && address.partId !== undefined
    ? `${segment(address.partId)}/${field}`
    : field;
}

/** [draft] Owner kind disambiguates node and edge fields; edge parts are not supported. */
export function parseTextKey(ownerId: Id, key: TextKey, owner: "node" | "edge"): TextAddress {
  const parts = key.split("/").map(segment);
  const first = parts[0];
  if (first === undefined || parts.length > 2 || (owner === "edge" && parts.length !== 1))
    throw new RangeError("Invalid text key for owner");
  if (owner === "edge") return { edgeId: ownerId, field: first };
  const second = parts[1];
  return second === undefined
    ? { nodeId: ownerId, field: first }
    : { nodeId: ownerId, partId: first, field: second };
}
