import { PROBLEM_RETRYABLE, PROBLEM_STATUS } from "@blanco/model";
import type { Problem, ProblemCode } from "@blanco/model";

export function problem(
  code: ProblemCode,
  message: string,
  requestId: string,
  affected?: readonly string[],
  retryable?: boolean,
): Problem {
  const value = retryable ?? PROBLEM_RETRYABLE[code];
  return affected === undefined
    ? { code, message, requestId, retryable: value }
    : { code, message, requestId, retryable: value, affected };
}

export function statusFor(code: ProblemCode): number {
  return PROBLEM_STATUS[code];
}
