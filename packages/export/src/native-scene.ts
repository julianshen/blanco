import { strFromU8 } from "fflate";
import { ASSET_MEDIA_TYPES, isOrderKey, LIMITS, validateScene } from "@blanco/model";
import type { Scene } from "@blanco/model";
import { invalid, NativeFailure } from "./native-zip";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const str = (value: unknown): value is string => typeof value === "string";
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const positiveInt = (value: unknown): boolean =>
  finite(value) && Number.isInteger(value) && value > 0;
// The schema counts Unicode code points, including line breaks.
const id = (value: unknown): boolean => str(value) && value.length > 0 && !/^.{129}/su.test(value);
const digest = (value: unknown): boolean => str(value) && /^[0-9a-f]{64}$/.test(value);
const point = (value: unknown): boolean =>
  record(value) && finite(value["x"]) && finite(value["y"]);

function list(value: unknown, validate: (item: unknown, path: string) => void, path: string): void {
  if (!Array.isArray(value)) invalid(`${path} must be an array`);
  for (let i = 0; i < value.length; i++) validate(value[i], `${path}[${String(i)}]`);
}

function shape(value: unknown, path: string): Record<string, unknown> {
  if (!record(value)) invalid(`${path} must be an object`);
  return value;
}

function fields(
  value: Record<string, unknown>,
  path: string,
  checks: Record<string, (item: unknown) => boolean>,
): void {
  for (const [key, check] of Object.entries(checks))
    if (!check(value[key])) invalid(`Invalid ${path}.${key}`);
}

function objectFields(value: Record<string, unknown>, path: string): void {
  fields(value, path, {
    id,
    v: positiveInt,
    order: (v) => str(v) && v.length <= 64 && isOrderKey(v),
    props: record,
    texts: (v) =>
      record(v) && Object.entries(v).every(([k, text]) => /^[^/]+(\/[^/]+)?$/.test(k) && str(text)),
  });
}

function endpoint(value: unknown): boolean {
  return (
    record(value) &&
    (value["kind"] === "point"
      ? point(value)
      : value["kind"] === "bound" &&
        id(value["target"]) &&
        str(value["portId"]) &&
        value["portId"].length > 0 &&
        point(value["fallback"]))
  );
}

/** Known v1 fields are validated without projecting away unknown JSON data. */
export function checkedScene(value: unknown): Scene {
  const scene = shape(value, "scene");
  if (scene["format"] !== "blanco" || !positiveInt(scene["version"]))
    invalid("Invalid scene format or version");
  if (scene["version"] !== 1)
    throw new NativeFailure("INCOMPATIBLE_VERSION", "Unsupported .blanco major version");
  fields(scene, "scene", { id, title: str });
  list(
    scene["nodes"],
    (raw, path) => {
      const node = shape(raw, path);
      objectFields(node, path);
      fields(node, path, {
        type: (v) => str(v) && /^[a-z0-9]+(\.[A-Za-z0-9-]+)+$/.test(v),
        parentId: (v) => v === null || id(v),
        createdBy: (v) => v === undefined || id(v),
        locked: (v) => v === undefined || typeof v === "boolean",
      });
      const pose = shape(node["pose"], `${path}.pose`);
      fields(pose, `${path}.pose`, {
        x: finite,
        y: finite,
        w: (v) => finite(v) && v > 0,
        h: (v) => finite(v) && v > 0,
        r: finite,
      });
      const ids = new Set<unknown>();
      list(
        node["assetIds"],
        (v, p) => {
          if (!id(v) || ids.has(v)) invalid(`Invalid or duplicate ${p}`);
          ids.add(v);
        },
        `${path}.assetIds`,
      );
    },
    "nodes",
  );
  list(
    scene["edges"],
    (raw, path) => {
      const edge = shape(raw, path);
      objectFields(edge, path);
      fields(edge, path, { type: str, a: endpoint, b: endpoint });
    },
    "edges",
  );
  const assetIds = new Set<unknown>();
  list(
    scene["assets"],
    (raw, path) => {
      const asset = shape(raw, path);
      fields(asset, path, {
        id,
        sha256: digest,
        name: str,
        size: positiveInt,
        width: positiveInt,
        height: positiveInt,
        mediaType: (v) => ASSET_MEDIA_TYPES.some((type) => type === v),
      });
      if ((asset["size"] as number) > LIMITS.assetBytes || assetIds.has(asset["id"]))
        invalid(`Invalid size or duplicate identifier at ${path}`);
      assetIds.add(asset["id"]);
    },
    "assets",
  );
  if (scene["plugins"] !== undefined)
    list(
      scene["plugins"],
      (raw, path) => {
        fields(shape(raw, path), path, { id: str, version: str });
      },
      "plugins",
    );
  const result = scene as unknown as Scene;
  // validateScene assumes a schema-shaped pose. Keep extensions only in the returned scene.
  const issues = validateScene({
    ...result,
    nodes: result.nodes.map(({ pose: { x, y, w, h, r }, ...node }) => ({
      ...node,
      pose: { x, y, w, h, r },
    })),
  });
  if (issues.length)
    invalid(issues.map(({ defect, id, detail }) => `${defect} (${id}): ${detail}`).join("\n"));
  // JSON.parse accepts exponents that overflow. Check all portable values, including unknown data.
  const layers: unknown[] = [value];
  while (layers.length) {
    const item = layers.pop();
    if (typeof item === "number" && !finite(item)) invalid("Nonfinite number in scene JSON");
    if (Array.isArray(item)) {
      for (const member of item) layers.push(member);
    } else if (record(item)) {
      for (const member of Object.values(item)) layers.push(member);
    }
  }
  return result;
}

/** Validate UTF-8 before fflate decodes, since its decoder may substitute replacement characters. */
export function decodeScene(bytes: Uint8Array): Scene {
  for (let i = 0; i < bytes.length;) {
    const first = bytes[i++] ?? 0;
    if (first < 0x80) continue;
    const count = first < 0xc2 ? 0 : first < 0xe0 ? 1 : first < 0xf0 ? 2 : first < 0xf5 ? 3 : 0;
    const second = bytes[i] ?? 0;
    if (
      !count ||
      i + count > bytes.length ||
      (first === 0xe0 && second < 0xa0) ||
      (first === 0xed && second >= 0xa0) ||
      (first === 0xf0 && second < 0x90) ||
      (first === 0xf4 && second >= 0x90)
    )
      invalid("Invalid UTF-8 in scene.json");
    for (let j = 0; j < count; j++) {
      if (((bytes[i++] ?? 0) & 0xc0) !== 0x80) invalid("Invalid UTF-8 in scene.json");
    }
  }
  return checkedScene(JSON.parse(strFromU8(bytes)) as unknown);
}
