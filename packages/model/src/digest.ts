import type { Scene, Sha256 } from "./scene";
import { encodeUtf8 } from "./utf8";
import { sha256Utf8 } from "./sha256";

function serialize(value: unknown, ancestors: Set<object>): string | undefined {
  if (value === undefined) return undefined;
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Canonical JSON requires finite numbers");
    return JSON.stringify(value);
  }
  if (typeof value !== "object") throw new TypeError("Canonical JSON requires JSON values");
  if (ancestors.has(value)) throw new TypeError("Canonical JSON cannot contain cycles");
  ancestors.add(value);
  let result: string;
  if (Array.isArray(value))
    result = `[${Array.from(value, (item: unknown) => serialize(item, ancestors) ?? "null").join(",")}]`;
  else {
    const object = value as Record<string, unknown>;
    const entries: string[] = [];
    for (const key of Object.keys(object).sort()) {
      const serialized = serialize(object[key], ancestors);
      if (serialized !== undefined) entries.push(`${JSON.stringify(key)}:${serialized}`);
    }
    result = `{${entries.join(",")}}`;
  }
  ancestors.delete(value);
  return result;
}

/**
 * Canonical scene bytes before UTF-8 encoding. [arch p24]
 * [draft] Only declared Scene fields are included at the root; nested plugin data is retained.
 * Undefined object properties are omitted; array holes/undefined follow JSON's null convention.
 * Nonfinite numbers, cycles and non-JSON values throw TypeError. Input is never mutated.
 */
export function canonicalJson(scene: Scene): string {
  const byId = (a: { readonly id: string }, b: { readonly id: string }): number =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const value = {
    format: scene.format,
    version: scene.version,
    id: scene.id,
    title: scene.title,
    nodes: [...scene.nodes].sort(byId),
    edges: [...scene.edges].sort(byId),
    assets: [...scene.assets].sort(byId),
    plugins: scene.plugins,
  };
  const result = serialize(value, new Set());
  if (result === undefined) throw new TypeError("Scene must serialize to an object");
  return result;
}

/** SHA-256 of UTF-8 canonical JSON via the caller's hash implementation. [arch p24] */
export function canonicalDigest(
  scene: Scene,
  sha256: (utf8: Uint8Array) => Promise<Sha256>,
): Promise<Sha256> {
  return sha256(encodeUtf8(canonicalJson(scene)));
}

/** Synchronous pure SHA-256 of canonical scene JSON. [arch p24] */
export function canonicalDigestSync(scene: Scene): Sha256 {
  return sha256Utf8(canonicalJson(scene));
}
