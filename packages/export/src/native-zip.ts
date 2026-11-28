import { Inflate, strFromU8 } from "fflate";
import type { Problem } from "@blanco/model";

export class NativeFailure extends Error {
  constructor(
    readonly code: Problem["code"],
    message: string,
  ) {
    super(message);
  }
}

export function invalid(message: string): never {
  throw new NativeFailure("VALIDATION", message);
}

export function tooLarge(message: string): never {
  throw new NativeFailure("TOO_LARGE", message);
}

export const ASSET_ENTRY = /^assets\/[0-9a-f]{64}$/;

interface Entry {
  name: string;
  flags: number;
  method: number;
  crc: number;
  compressed: number;
  size: number;
  offset: number;
}

interface ArchiveLimits {
  readonly archiveEntries: number;
  readonly archiveBytes: number;
  readonly assetBytes: number;
}

/** [draft] Single-disk ZIP32 using stored or deflated files and optional data descriptors. */
export function readZip(bytes: Uint8Array, limits: ArchiveLimits): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number): number => view.getUint16(at, true);
  const u32 = (at: number): number => view.getUint32(at, true);

  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < Math.max(0, bytes.length - 65557)) invalid("Missing ZIP directory");
  const count = u16(end + 10);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count) invalid("Split ZIP is unsupported");
  if (count > limits.archiveEntries) tooLarge("Archive entry count exceeds limit");
  const central = u32(end + 16);
  if (central + u32(end + 12) !== end) invalid("Invalid ZIP directory size");

  const entries: Entry[] = [];
  const names = new Set<string>();
  let declaredTotal = 0;
  let at = central;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || u32(at) !== 0x02014b50) invalid("Invalid ZIP directory entry");
    const nameEnd = at + 46 + u16(at + 28);
    const next = nameEnd + u16(at + 30) + u16(at + 32);
    if (next > end || u16(at + 34)) invalid("Invalid ZIP directory entry bounds");
    if (nameEnd - at - 46 !== 10 && nameEnd - at - 46 !== 71) invalid("Invalid archive entry name");
    const name = strFromU8(bytes.subarray(at + 46, nameEnd), true);
    if (name !== "scene.json" && !ASSET_ENTRY.test(name))
      invalid(`Invalid archive entry name: ${name}`);
    if (names.has(name)) invalid(`Duplicate archive entry: ${name}`);
    names.add(name);
    const entry: Entry = {
      name,
      flags: u16(at + 8),
      method: u16(at + 10),
      crc: u32(at + 16),
      compressed: u32(at + 20),
      size: u32(at + 24),
      offset: u32(at + 42),
    };
    if (entry.flags & ~0x080e || (entry.method !== 0 && entry.method !== 8))
      invalid(`Unsupported ZIP flags or compression: ${name}`);
    if (name !== "scene.json" && entry.size > limits.assetBytes)
      tooLarge(`Asset exceeds size limit: ${name}`);
    declaredTotal += entry.size;
    if (declaredTotal > limits.archiveBytes) tooLarge("Archive exceeds decompressed size limit");
    entries.push(entry);
    at = next;
  }
  if (at !== end || !names.has("scene.json")) invalid("Invalid directory or missing scene.json");

  // Cross-check actual local headers against the directory before publishing any entry.
  entries.sort((a, b) => a.offset - b.offset);
  const payloads = entries.map((entry, i) => {
    const start = entry.offset;
    const boundary = entries[i + 1]?.offset ?? central;
    if (
      (i === 0 && start !== 0) ||
      start + 30 > boundary ||
      boundary > central ||
      u32(start) !== 0x04034b50 ||
      u16(start + 6) !== entry.flags ||
      u16(start + 8) !== entry.method
    )
      invalid(`Invalid local ZIP header: ${entry.name}`);
    const nameEnd = start + 30 + u16(start + 26);
    const dataStart = nameEnd + u16(start + 28);
    const dataEnd = dataStart + entry.compressed;
    if (
      dataEnd > boundary ||
      nameEnd - start - 30 !== entry.name.length ||
      strFromU8(bytes.subarray(start + 30, nameEnd), true) !== entry.name
    )
      invalid(`Local ZIP name or size mismatch: ${entry.name}`);
    const fields = [entry.crc, entry.compressed, entry.size];
    const local = [u32(start + 14), u32(start + 18), u32(start + 22)];
    if (entry.flags & 8) {
      const length = boundary - dataEnd;
      const descriptor = dataEnd + (length === 16 ? 4 : 0);
      if (
        (length !== 12 && length !== 16) ||
        (length === 16 && u32(dataEnd) !== 0x08074b50) ||
        fields.some((n, j) => u32(descriptor + j * 4) !== n || (local[j] !== 0 && local[j] !== n))
      )
        invalid(`Invalid ZIP data descriptor: ${entry.name}`);
    } else if (dataEnd !== boundary || fields.some((n, j) => local[j] !== n)) {
      invalid(`Local ZIP size or checksum mismatch: ${entry.name}`);
    }
    return bytes.subarray(dataStart, dataEnd);
  });

  const table = Uint32Array.from({ length: 256 }, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    return crc;
  });
  const result = new Map<string, Uint8Array>();
  let total = 0;
  for (const [i, entry] of entries.entries()) {
    const payload = payloads[i];
    if (!payload) invalid("Missing ZIP payload");
    let size = 0;
    let crc = 0xffffffff;
    const chunks: Uint8Array[] = [];
    const accept = (chunk: Uint8Array): void => {
      size += chunk.length;
      total += chunk.length;
      if (total > limits.archiveBytes) tooLarge("Archive exceeds decompressed size limit");
      if (entry.name !== "scene.json" && size > limits.assetBytes)
        tooLarge(`Asset exceeds size limit: ${entry.name}`);
      if (size > entry.size) invalid(`Incorrect decompressed length: ${entry.name}`);
      for (const byte of chunk) crc = (crc >>> 8) ^ (table[(crc ^ byte) & 255] ?? 0);
      if (chunk.length) chunks.push(chunk);
    };
    if (entry.method === 0) {
      accept(payload);
    } else {
      if (!payload.length) invalid(`Empty deflate stream: ${entry.name}`);
      const inflate = new Inflate(accept);
      // A bounded compressed slice limits output produced before the callback can stop decoding.
      const chunkSize = 1024;
      for (let pos = 0; pos < payload.length; pos += chunkSize) {
        const end = Math.min(pos + chunkSize, payload.length);
        inflate.push(payload.subarray(pos, end), end === payload.length);
      }
    }
    if (size !== entry.size || (crc ^ 0xffffffff) >>> 0 !== entry.crc)
      invalid(`ZIP size or checksum mismatch: ${entry.name}`);
    const data = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    result.set(entry.name, data);
  }
  return result;
}
