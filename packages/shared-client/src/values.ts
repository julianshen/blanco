import { PROBLEM_RETRYABLE } from "@blanco/model";
import type { Cleanup, Problem, ProblemCode, Result } from "@blanco/model";

export function failure(code: ProblemCode, requestId: string, message: string): Problem {
  return { code, requestId, message, retryable: PROBLEM_RETRYABLE[code] };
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

/** Mirror the historyDescription wire schema for outbound and inbound frames. */
export function validHistoryDescription(value: unknown): value is string {
  const maxCodePoints = 200;
  return (
    typeof value === "string" &&
    value.length <= maxCodePoints * 2 &&
    Array.from(value).length <= maxCodePoints &&
    !value.includes("\0") &&
    !/[\uD800-\uDFFF]/u.test(value) &&
    !/<(?:[!?]|\/?[A-Za-z][^<>]*>)/u.test(value)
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
