import type { Capability } from "@blanco/model";

/** Reference server features and policy-gated export supported by the demo. */
export const SERVER_CAPABILITIES: readonly Capability[] = [
  "offlineQueue",
  "history",
  "richTextMerge",
  "presence",
  "assets",
  "comments",
  "export",
];
