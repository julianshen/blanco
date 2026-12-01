import { HISTORY_STACK_LIMIT } from "@blanco/model";

/** [R-25, R-15] Working copy for the two undo-unavailable reasons. */
export function historyUnavailableCopy(reasons: readonly (string | undefined)[]): string {
  if (reasons.includes("new-epoch")) return "Undo starts fresh after a version is restored.";
  if (reasons.includes("expired"))
    return `Only your last ${String(HISTORY_STACK_LIMIT)} changes can be undone.`;
  return "";
}
