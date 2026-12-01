import { PROBLEM_CODES, PROBLEM_RETRYABLE } from "@blanco/model";
import type { ProblemCode } from "@blanco/model";
import type { ConnectionClose } from "./contracts";

export type CloseAction =
  | { readonly kind: "reconnect" }
  | { readonly kind: "reauthenticate" }
  | { readonly kind: "stop"; readonly code: ProblemCode; readonly message: string };

const ACCESS_REMOVED = "Access removed";
const PROBLEM_CODE_SET: ReadonlySet<string> = new Set(PROBLEM_CODES);

function isProblemCode(value: string): value is ProblemCode {
  return PROBLEM_CODE_SET.has(value);
}

/** [draft; R-26] The client's next step for a server close that carried no usable error frame. */
export function classifyClose({ code, reason }: ConnectionClose): CloseAction {
  if (code === 1001 || code === 1011 || code === 1012 || code === 1013)
    return { kind: "reconnect" };
  if (code !== 1008) return { kind: "reconnect" };
  if (reason === ACCESS_REMOVED)
    return { kind: "stop", code: "PERMISSION_DENIED", message: ACCESS_REMOVED };
  if (!isProblemCode(reason))
    return { kind: "stop", code: "UNAVAILABLE", message: reason || "The room closed" };
  if (reason === "UNAUTHENTICATED") return { kind: "reauthenticate" };
  if (PROBLEM_RETRYABLE[reason]) return { kind: "reconnect" };
  return { kind: "stop", code: reason, message: reason };
}
