/** C-06 and T-07 working limit for the shared transaction outbox. */
export const MAX_PENDING_TRANSACTIONS = 1_000;

export const OUTBOX_OVERFLOW_MESSAGE =
  "Too many unsent changes. Save an editable file to keep them.";
