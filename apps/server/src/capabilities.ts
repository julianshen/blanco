import type { Capability } from "@blanco/model";

/** What the reference server implements: durable submits, retries, undo, text, presence and assets. */
export const SERVER_CAPABILITIES: readonly Capability[] = [
  "offlineQueue",
  "history",
  "richTextMerge",
  "presence",
  "assets",
  "comments",
];
