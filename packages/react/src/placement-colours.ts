import type { JsonValue } from "@blanco/model";
import { color } from "@blanco/theme";
export type FillKind = "sticky" | "shape";
export function placementKind(type: string | null): FillKind | null {
  if (type === "core.sticky") return "sticky";
  return type && ["core.rect", "core.ellipse", "core.diamond"].includes(type) ? "shape" : null;
}
export interface PlacementColours {
  readonly read: (kind: FillKind) => string | null;
  readonly props: (type: string) => Record<string, JsonValue>;
  readonly subscribe: (listener: () => void) => () => void;
  set(kind: FillKind, value: JsonValue): void;
}
export function createPlacementColours(key?: string): PlacementColours {
  const values: Record<FillKind, string | null> = { sticky: "yellow", shape: null };
  const listeners = new Set<() => void>();
  const valid = (kind: FillKind, v: unknown): v is string | null => {
    if (v === null) return kind === "shape";
    if (typeof v !== "string") return false;
    return (
      /^#[0-9a-f]{6}$/u.test(v) ||
      (kind === "sticky" ? Object.hasOwn(color, "sticky." + v) : Object.hasOwn(color, v))
    );
  };
  if (key)
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (raw && typeof raw === "object")
        for (const kind of ["sticky", "shape"] as const) {
          const v = Reflect.get(raw, kind) as unknown;
          if (valid(kind, v)) values[kind] = v;
        }
    } catch {
      /* Keep the defaults when storage is unavailable. */
    }
  return {
    read: (kind: FillKind) => values[kind],
    props: (type: string): Record<string, JsonValue> => {
      const kind = placementKind(type);
      return kind === "sticky"
        ? { color: values.sticky }
        : kind === "shape"
          ? { fill: values.shape }
          : {};
    },
    set(kind: FillKind, value: JsonValue) {
      if (!valid(kind, value) || values[kind] === value) return;
      values[kind] = value;
      if (key)
        try {
          localStorage.setItem(key, JSON.stringify(values));
        } catch {
          /* Keep the per-mount choice. */
        }
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
