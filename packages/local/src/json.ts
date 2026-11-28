import type { ProblemCode, Result } from "@blanco/model";

/** JSON storage isolation; local records contain no engine handles or blobs. */
export function copy<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
/** Canonical JSON for submitted operations: ordered arrays, UTF-16 sorted object keys. */
export function canonicalOps(value: unknown): string {
  const seen = new Set<object>();
  const encode = (v: unknown): string | undefined => {
    if (v === undefined) return undefined;
    if (v === null || typeof v === "string" || typeof v === "boolean") return JSON.stringify(v);
    if (typeof v === "number" && Number.isFinite(v)) return JSON.stringify(v);
    if (typeof v !== "object" || seen.has(v))
      throw new TypeError("Operations must be finite acyclic JSON");
    seen.add(v);
    const result = Array.isArray(v)
      ? `[${Array.from(v, (item: unknown) => encode(item) ?? "null").join(",")}]`
      : `{${Object.keys(v)
          .sort()
          .flatMap((key) => {
            const item = encode((v as Record<string, unknown>)[key]);
            return item === undefined ? [] : [`${JSON.stringify(key)}:${item}`];
          })
          .join(",")}}`;
    seen.delete(v);
    return result;
  };
  return encode(value) ?? "null";
}
export function problem(code: ProblemCode, requestId: string, message: string): Result<never> {
  return { ok: false, problem: { code, requestId, message, retryable: false } };
}
