import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { ASSET_MEDIA_TYPES } from "@blanco/model";
import type { AssetMediaType } from "@blanco/model";

/** Bytes for one reserved asset, addressable by the service-assigned object key. */
export interface AssetStore {
  put(objectKey: string, bytes: Uint8Array): Promise<void>;
  read(objectKey: string): Promise<Uint8Array | undefined>;
}

export function isAssetMediaType(value: string): value is AssetMediaType {
  return (ASSET_MEDIA_TYPES as readonly string[]).includes(value);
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

function uint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function uint24LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e) return;
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return;
  const width = uint32BE(bytes, 16);
  const height = uint32BE(bytes, 20);
  return width > 0 && height > 0 ? { width, height } : undefined;
}

function jpegSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return;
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
      if (offset + 9 > bytes.length) return;
      const height = uint16BE(bytes, offset + 5);
      const width = uint16BE(bytes, offset + 7);
      return width > 0 && height > 0 ? { width, height } : undefined;
    }
    offset += 2 + length;
  }
  return undefined;
}

function webpSize(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes.length < 30) return;
  if (bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) return;
  if (bytes[8] !== 0x57 || bytes[9] !== 0x45 || bytes[10] !== 0x42 || bytes[11] !== 0x50) return;
  const chunk = String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0);
  if (chunk === "VP8 ") {
    const width = uint16LE(bytes, 26) & 0x3fff;
    const height = uint16LE(bytes, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : undefined;
  }
  if (chunk === "VP8L") {
    const bits = uint32LE(bytes, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { width, height };
  }
  if (chunk === "VP8X") {
    const width = uint24LE(bytes, 24) + 1;
    const height = uint24LE(bytes, 27) + 1;
    return { width, height };
  }
  return undefined;
}

function uint32LE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

/** Reads only the dimensions the asset table declares. [arch p6, product p6] */
export function imageSize(
  mediaType: AssetMediaType,
  bytes: Uint8Array,
): { width: number; height: number } | undefined {
  if (mediaType === "image/png") return pngSize(bytes);
  if (mediaType === "image/jpeg") return jpegSize(bytes);
  return webpSize(bytes);
}

function keyPath(root: string, objectKey: string): string {
  const candidate = resolve(root, objectKey);
  if (candidate !== root && !candidate.startsWith(root + sep))
    throw new Error("Asset key escapes the asset directory");
  return candidate;
}

/** Demo object store: one directory from the environment. [R-22] */
export function createFileAssetStore(directory: string): AssetStore {
  const root = resolve(directory);
  return {
    async put(objectKey, bytes) {
      const file = keyPath(root, objectKey);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, bytes);
    },
    async read(objectKey) {
      try {
        return new Uint8Array(await readFile(keyPath(root, objectKey)));
      } catch {
        return undefined;
      }
    },
  };
}
