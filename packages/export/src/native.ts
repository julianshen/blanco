import { strToU8, zipSync } from "fflate";
import { LIMITS, sha256Hex } from "@blanco/model";
import type { Result, Scene, Sha256 } from "@blanco/model";
import { checkedScene, decodeScene } from "./native-scene";
import { invalid, NativeFailure, readZip, tooLarge } from "./native-zip";

/** [draft] Hosts can tighten numeric reference caps for import. */
export type NativeFileLimits = Partial<{ readonly [K in keyof typeof LIMITS]: number }>;

function attempt<T>(action: () => T): Result<T> {
  try {
    return { ok: true, value: action() };
  } catch (error) {
    return {
      ok: false,
      problem: {
        code: error instanceof NativeFailure ? error.code : "VALIDATION",
        message: error instanceof Error ? error.message : "Invalid native archive",
        requestId: "native-file",
        retryable: false,
      },
    };
  }
}

/** [draft] Identify media type from the format signature. Image decoding is a separate concern. */
function mediaType(bytes: Uint8Array): string | undefined {
  const match = (start: number, signature: readonly number[]): boolean =>
    signature.every((b, i) => bytes[start + i] === b);
  if (match(0, [137, 80, 78, 71, 13, 10, 26, 10])) return "image/png";
  if (match(0, [255, 216, 255])) return "image/jpeg";
  if (match(0, [82, 73, 70, 70]) && match(8, [87, 69, 66, 80])) return "image/webp";
  return undefined;
}

function checkAssets(scene: Scene, assets: ReadonlyMap<Sha256, Uint8Array>, limit: number): void {
  const seen = new Map<Sha256, string | undefined>();
  for (const asset of scene.assets) {
    const bytes = assets.get(asset.sha256);
    if (!bytes) invalid(`Missing asset ${asset.sha256} for ${asset.id}`);
    if (bytes.length > limit || asset.size > limit)
      tooLarge(`Asset exceeds size limit: ${asset.id}`);
    if (asset.size !== bytes.length) invalid(`Incorrect asset size: ${asset.id}`);
    if (!seen.has(asset.sha256)) {
      if (sha256Hex(bytes) !== asset.sha256) invalid(`Incorrect asset SHA-256: ${asset.sha256}`);
      seen.set(asset.sha256, mediaType(bytes));
    }
    if (seen.get(asset.sha256) !== asset.mediaType)
      invalid(`Incorrect asset media type: ${asset.id}`);
  }
  for (const digest of assets.keys())
    if (!seen.has(digest)) invalid(`Unreferenced archive asset: ${digest}`);
}

/** Write a deterministic, portable ZIP. [arch p6; draft] */
export function writeNativeFile(
  scene: Scene,
  assets: ReadonlyMap<Sha256, Uint8Array>,
): Result<Uint8Array> {
  return attempt(() => {
    const json = JSON.stringify(scene, (_key, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value))
        invalid("Nonfinite number in scene");
      return value;
    });
    const portable = checkedScene(JSON.parse(json) as unknown);
    const referenced = new Map<Sha256, Uint8Array>();
    for (const { sha256 } of portable.assets) {
      const data = assets.get(sha256);
      if (data) referenced.set(sha256, data);
    }
    checkAssets(portable, referenced, LIMITS.assetBytes);
    if (referenced.size + 1 > LIMITS.archiveEntries) tooLarge("Archive entry count exceeds limit");
    const contents: Record<string, Uint8Array> = { "scene.json": strToU8(json) };
    let total = contents["scene.json"]?.length ?? 0;
    for (const digest of [...referenced.keys()].sort()) {
      const data = referenced.get(digest);
      if (!data) invalid("Missing referenced asset");
      total += data.length;
      contents[`assets/${digest}`] = data;
    }
    if (total > LIMITS.archiveBytes) tooLarge("Archive exceeds decompressed size limit");
    return zipSync(contents, { level: 0, mtime: new Date(1980, 0, 1) });
  });
}

/** Fully validate an archive before returning its scene or assets. [arch p6; draft] */
export function readNativeFile(
  bytes: Uint8Array,
  limits: NativeFileLimits = {},
): Result<{ readonly scene: Scene; readonly assets: ReadonlyMap<Sha256, Uint8Array> }> {
  return attempt(() => {
    const cap = (key: "archiveEntries" | "archiveBytes" | "assetBytes"): number => {
      const requested = limits[key] ?? LIMITS[key];
      if (!Number.isSafeInteger(requested) || requested < 0)
        invalid(`Invalid native limit: ${key}`);
      return Math.min(requested, LIMITS[key]);
    };
    const assetBytes = cap("assetBytes");
    const entries = readZip(bytes, {
      archiveEntries: cap("archiveEntries"),
      archiveBytes: cap("archiveBytes"),
      assetBytes,
    });
    const json = entries.get("scene.json");
    if (!json) invalid("Missing scene.json");
    const scene = decodeScene(json);
    const assets = new Map<Sha256, Uint8Array>();
    for (const [name, data] of entries) if (name !== "scene.json") assets.set(name.slice(7), data);
    checkAssets(scene, assets, assetBytes);
    return { scene, assets };
  });
}
