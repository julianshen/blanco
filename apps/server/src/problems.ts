import { PROBLEM_STATUS } from "@blanco/model";
import type { Problem, ProblemCode } from "@blanco/model";

export function problem(
  code: ProblemCode,
  message: string,
  requestId: string,
  affected?: readonly string[],
): Problem {
  return affected === undefined
    ? { code, message, requestId, retryable: false }
    : { code, message, requestId, retryable: false, affected };
}

export function statusFor(code: ProblemCode): number {
  return PROBLEM_STATUS[code];
}
