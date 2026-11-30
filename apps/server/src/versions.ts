import type { VersionSummary } from "@blanco/model";
import type { VersionRecord } from "./storage.ts";

export function versionSummary(record: VersionRecord): VersionSummary {
  return {
    versionId: record.id,
    boardId: record.boardId,
    name: record.name,
    checkpointId: record.checkpointId,
    epoch: record.epoch,
    seq: record.seq,
    createdBy: record.createdBy,
    createdAt: record.createdAt,
    restoredFrom: record.restoredFrom,
    assetIds: record.assetIds,
  };
}
