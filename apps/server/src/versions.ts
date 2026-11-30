import type { VersionRecord } from "./storage.ts";

/** [draft] The OpenAPI versions routes say "Body not drafted". */
export interface VersionSummary {
  readonly versionId: string;
  readonly boardId: string;
  readonly name: string;
  readonly checkpointId: string;
  readonly epoch: number;
  readonly seq: number;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly restoredFrom: string | null;
  readonly assetIds: readonly string[];
}

export interface VersionList {
  readonly versions: readonly VersionSummary[];
}

export interface VersionCreate {
  readonly version: VersionSummary;
}

export interface VersionPreview {
  readonly version: VersionSummary;
  readonly expectedEpoch: number;
  readonly expectedSeq: number;
  readonly stateUrl: string;
}

export interface VersionRestore {
  readonly versionId: string;
  readonly epoch: number;
  readonly head: number;
}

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
