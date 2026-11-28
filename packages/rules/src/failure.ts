import type { Id, Problem, ProblemCode, Result } from "@blanco/model";

export class RuleFailure extends Error {
  constructor(readonly problem: Problem) {
    super(problem.message);
  }
}
export function reject(code: ProblemCode, message: string, requestId: string, id?: Id): never {
  throw new RuleFailure({
    code,
    message,
    requestId,
    retryable: false,
    ...(id === undefined ? {} : { affected: [id] }),
  });
}
export function failure(error: unknown, requestId: string): Result<never> {
  if (!(error instanceof RuleFailure)) throw error;
  return { ok: false, problem: { ...error.problem, requestId } };
}
