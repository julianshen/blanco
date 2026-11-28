import type { Cleanup } from "@blanco/model";

/** Run all teardown steps in reverse order, then surface all failures together. */
export function runCleanups(cleanups: readonly Cleanup[]): void {
  const errors: unknown[] = [];
  for (const cleanup of [...cleanups].reverse()) {
    try {
      cleanup();
    } catch (error) {
      if (error instanceof AggregateError) errors.push(...(error.errors as unknown[]));
      else errors.push(error);
    }
  }
  if (errors.length) throw new AggregateError(errors, "Editor cleanup failed");
}
