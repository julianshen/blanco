import { ASSET_MEDIA_TYPES, LIMITS } from "@blanco/model";
import type { AssetMediaType, Id, Result, SceneAsset, Sha256 } from "@blanco/model";
import type { AssetPort } from "@blanco/session";
import type { AssetRecord } from "./store";
import { problem } from "./json";

export interface StagedAsset {
  readonly meta: SceneAsset;
  readonly record: AssetRecord;
}

function isSupportedMediaType(type: string): type is AssetMediaType {
  return (ASSET_MEDIA_TYPES as readonly string[]).includes(type);
}

function uint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function uint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function uint24LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function uint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function parsePngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a ||
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    return null;
  }
  const width = uint32BE(bytes, 16);
  const height = uint32BE(bytes, 20);
  return width > 0 && height > 0 ? { width, height } : null;
}

function parseJpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1] ?? 0;
    if (
      marker === 0xd8 ||
      marker === 0xd9 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      offset += 2;
      continue;
    }
    if (offset + 3 >= bytes.length) break;
    const length = uint16BE(bytes, offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) break;
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (offset + 9 <= bytes.length) {
        const height = uint16BE(bytes, offset + 5);
        const width = uint16BE(bytes, offset + 7);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      return null;
    }
    offset += 2 + length;
  }
  return null;
}

function parseWebpSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 30) return null;
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50
  ) {
    return null;
  }
  const chunk = String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0);
  if (chunk === "VP8 " && bytes.length >= 30) {
    const width = uint16LE(bytes, 26) & 0x3fff;
    const height = uint16LE(bytes, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    const b0 = bytes[21] ?? 0;
    const b1 = bytes[22] ?? 0;
    const b2 = bytes[23] ?? 0;
    const b3 = bytes[24] ?? 0;
    const bits = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunk === "VP8X" && bytes.length >= 30) {
    const width = uint24LE(bytes, 24) + 1;
    const height = uint24LE(bytes, 27) + 1;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

export function readImageDimensions(
  bytes: Uint8Array,
  mediaType: AssetMediaType,
): { width: number; height: number } | null {
  return mediaType === "image/png"
    ? parsePngSize(bytes)
    : mediaType === "image/jpeg"
      ? parseJpegSize(bytes)
      : parseWebpSize(bytes);
}

async function sha256Hex(bytes: Uint8Array): Promise<Sha256> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy.buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** [draft] Local asset identity is derived from the full content digest. */
export function assetIdForDigest(sha256: Sha256): Id {
  return `asset-${sha256}`;
}

async function decodeImage(blob: Blob): Promise<void> {
  if (typeof createImageBitmap === "function") {
    const image = await createImageBitmap(blob);
    image.close();
    return;
  }

  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => {
        resolve();
      };
      image.onerror = () => {
        reject(new Error("Image decode failed"));
      };
      image.src = url;
    });
  } finally {
    image.onload = null;
    image.onerror = null;
    URL.revokeObjectURL(url);
  }
}

export function createLocalAssets(options: {
  readonly boardId: Id;
  readonly isClosed: () => boolean;
  readonly getSceneAssets: () => readonly SceneAsset[];
  readonly initialRecords?: readonly AssetRecord[];
}): {
  readonly pending: () => boolean;
  readonly port: AssetPort;
  readonly assetInfo: (assetId: Id) => SceneAsset | undefined;
  readonly pendingRecords: (assetIds: readonly Id[]) => readonly AssetRecord[];
  readonly markPersisted: (records: readonly AssetRecord[]) => void;
} {
  const persisted = new Map<Id, AssetRecord>(
    (options.initialRecords ?? []).map((record) => [record.assetId, record]),
  );
  const staged = new Map<Id, StagedAsset & { owners: number }>();
  const shaToId = new Map<Sha256, Id>();

  for (const meta of options.getSceneAssets()) {
    shaToId.set(meta.sha256, meta.id);
  }
  for (const record of persisted.values()) {
    if (!shaToId.has(record.sha256)) shaToId.set(record.sha256, record.assetId);
  }

  const findBySha = (sha256: Sha256): Id | undefined => {
    const known = shaToId.get(sha256);
    if (known !== undefined) return known;
    const inScene = options.getSceneAssets().find((a) => a.sha256 === sha256);
    if (inScene) {
      shaToId.set(sha256, inScene.id);
      return inScene.id;
    }
    return undefined;
  };

  const isIdUsed = (id: Id): boolean =>
    persisted.has(id) ||
    staged.has(id) ||
    options.getSceneAssets().some((asset) => asset.id === id);

  const allocateAssetId = (sha256: Sha256): Id => {
    const base = assetIdForDigest(sha256);
    if (!isIdUsed(base)) return base;
    // A legacy record may already own this ID with different bytes.
    let index = 2;
    while (isIdUsed(`${base}-${String(index)}`)) index += 1;
    return `${base}-${String(index)}`;
  };

  let reading = 0;
  async function stage(file: Blob, name: string): Promise<Result<{ readonly assetId: Id }>> {
    if (options.isClosed()) {
      return problem("UNAVAILABLE", options.boardId, "Session is closed");
    }
    if (file.size > LIMITS.assetBytes) {
      return problem(
        "TOO_LARGE",
        options.boardId,
        `Asset exceeds ${String(LIMITS.assetBytes)} byte limit`,
      );
    }
    if (!isSupportedMediaType(file.type)) {
      return problem(
        "VALIDATION",
        options.boardId,
        `Unsupported asset media type ${file.type || "unknown"}`,
      );
    }
    let bytes: Uint8Array<ArrayBuffer>;
    let sha256: Sha256;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > LIMITS.assetBytes) {
        return problem(
          "TOO_LARGE",
          options.boardId,
          `Asset exceeds ${String(LIMITS.assetBytes)} byte limit`,
        );
      }
      if (bytes.byteLength !== file.size) {
        return problem("VALIDATION", options.boardId, "Asset size does not match file bytes");
      }
      sha256 = await sha256Hex(bytes);
    } catch {
      return problem("UNAVAILABLE", options.boardId, "Could not read asset bytes");
    }

    const dimensions = readImageDimensions(bytes, file.type);
    const invalidImage = (): Result<never> =>
      problem("VALIDATION", options.boardId, `Asset bytes are not a valid ${file.type} image`);
    if (!dimensions) {
      return invalidImage();
    }
    if (typeof createImageBitmap !== "function" && typeof Image !== "function") {
      return problem("UNAVAILABLE", options.boardId, "Image decoding is unavailable");
    }
    const blob = new Blob([bytes], { type: file.type });
    try {
      await decodeImage(blob);
    } catch {
      return invalidImage();
    }
    if (options.isClosed()) {
      return problem("UNAVAILABLE", options.boardId, "Session is closed");
    }

    const existingId = findBySha(sha256);
    if (existingId !== undefined && (persisted.has(existingId) || staged.has(existingId))) {
      const entry = staged.get(existingId);
      if (entry) entry.owners++;
      return { ok: true, value: { assetId: existingId } };
    }

    const assetId = existingId ?? allocateAssetId(sha256);
    const { width, height } = dimensions;
    const meta: SceneAsset = {
      id: assetId,
      sha256,
      name: name || assetId,
      mediaType: file.type,
      size: bytes.byteLength,
      width,
      height,
    };
    const record: AssetRecord = {
      boardId: options.boardId,
      assetId,
      sha256,
      blob,
      upload: "ready",
    };
    staged.set(assetId, { meta, record, owners: 1 });
    shaToId.set(sha256, assetId);
    return { ok: true, value: { assetId } };
  }
  return {
    pending: () => reading > 0 || staged.size > 0,
    port: {
      async stage(file, name) {
        reading++;
        try {
          return await stage(file, name);
        } finally {
          reading--;
        }
      },
      discardStaged(assetId) {
        const entry = staged.get(assetId);
        if (!entry || options.getSceneAssets().some((asset) => asset.id === assetId)) return;
        if (--entry.owners > 0) return;
        staged.delete(assetId);
        shaToId.delete(entry.record.sha256);
      },
      status(assetId) {
        if (options.isClosed()) return "unavailable";
        if (staged.has(assetId) || persisted.has(assetId)) return "ready";
        return "unavailable";
      },

      retry(assetId) {
        if (options.isClosed()) {
          return Promise.resolve(problem("UNAVAILABLE", assetId, "Session is closed"));
        }
        if (staged.has(assetId) || persisted.has(assetId)) {
          return Promise.resolve({ ok: true, value: { assetId } });
        }
        return Promise.resolve(problem("NOT_FOUND", assetId, `Asset ${assetId} not found`));
      },

      read(assetId) {
        if (options.isClosed()) {
          return Promise.resolve(problem("UNAVAILABLE", assetId, "Session is closed"));
        }
        const record = staged.get(assetId)?.record ?? persisted.get(assetId);
        if (!record) {
          return Promise.resolve(problem("NOT_FOUND", assetId, `Asset ${assetId} not found`));
        }
        return Promise.resolve({ ok: true, value: record.blob });
      },
    },

    assetInfo(assetId) {
      return staged.get(assetId)?.meta ?? options.getSceneAssets().find((a) => a.id === assetId);
    },

    pendingRecords(assetIds) {
      const records: AssetRecord[] = [];
      for (const id of new Set(assetIds)) {
        if (persisted.has(id)) continue;
        const item = staged.get(id);
        if (item) records.push(item.record);
      }
      return records;
    },

    markPersisted(records) {
      for (const record of records) {
        persisted.set(record.assetId, record);
        staged.delete(record.assetId);
        shaToId.set(record.sha256, record.assetId);
      }
    },
  };
}
