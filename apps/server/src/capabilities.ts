import type { Capability } from "@blanco/model";

/** What S2 actually implements: durable submits and offline retry deduplication. */
export const SERVER_CAPABILITIES: readonly Capability[] = ["offlineQueue"];
