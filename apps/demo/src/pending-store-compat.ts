import type { createIndexedDbPendingStore } from "@blanco/local";
import type { PendingStore } from "@blanco/shared-client";

type Compatible<T extends PendingStore> = T;

/** Type-only check at the application boundary where both adapters can be imported. */
export type CompatibleIndexedDbPendingStore = Compatible<
  ReturnType<typeof createIndexedDbPendingStore>
>;
