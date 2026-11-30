import type { Capability } from "@blanco/model";

/** What S3 actually implements: durable submits, offline retry deduplication and server-checked undo. */
export const SERVER_CAPABILITIES: readonly Capability[] = ["offlineQueue", "history"];
