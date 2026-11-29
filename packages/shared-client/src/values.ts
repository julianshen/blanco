import type { Cleanup, Problem, ProblemCode, Result } from "@blanco/model";

export function failure(code: ProblemCode, requestId: string, message: string): Problem {
  return { code, requestId, message, retryable: code === "UNAVAILABLE" || code === "RATE_LIMITED" };
}

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err(problem: Problem): Result<never> {
  return { ok: false, problem };
}

export function copy<T>(value: T): T {
  if (Array.isArray(value)) return Object.freeze(value.map((item: unknown) => copy(item))) as T;
  if (value && typeof value === "object") {
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map(([key, item]: [string, unknown]) => [key, copy(item)]),
      ),
    ) as T;
  }
  return value;
}

export function fingerprint(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown): unknown =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a === b ? 0 : 1)))
      : item,
  );
}

export class Listeners<T> {
  private readonly callbacks = new Set<(value: T) => void>();

  add(callback: (value: T) => void): Cleanup {
    const listener = (value: T): void => {
      callback(value);
    };
    this.callbacks.add(listener);
    return () => {
      this.callbacks.delete(listener);
    };
  }

  emit(value: T): void {
    for (const callback of [...this.callbacks]) {
      if (this.callbacks.has(callback)) callback(value);
    }
  }

  clear(): void {
    this.callbacks.clear();
  }
}
