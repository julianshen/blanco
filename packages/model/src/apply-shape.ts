import type { Op } from "./wire";
import { isOrderKey } from "./order";

/** Internal structural boundary guards; domain schemas and ports are intentionally excluded. */
export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}
function json(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || ancestors.has(value)) return false;
  ancestors.add(value);
  const valid = Object.values(value).every((item: unknown) => json(item, ancestors));
  ancestors.delete(value);
  return valid;
}
function props(value: unknown): boolean {
  return record(value) && json(value);
}
function texts(value: unknown): boolean {
  return (
    record(value) &&
    Object.entries(value).every(
      ([key, text]) =>
        key.split("/").length <= 2 && key.split("/").every(id) && typeof text === "string",
    )
  );
}
function pose(value: unknown): boolean {
  return (
    record(value) &&
    ["x", "y", "w", "h", "r"].every(
      (key) => typeof value[key] === "number" && Number.isFinite(value[key]),
    ) &&
    Number(value["w"]) > 0 &&
    Number(value["h"]) > 0
  );
}
function point(value: unknown): boolean {
  return (
    record(value) &&
    typeof value["x"] === "number" &&
    Number.isFinite(value["x"]) &&
    typeof value["y"] === "number" &&
    Number.isFinite(value["y"])
  );
}
function endpoint(value: unknown): boolean {
  return (
    record(value) &&
    ((value["kind"] === "point" && point(value)) ||
      (value["kind"] === "bound" &&
        id(value["target"]) &&
        id(value["portId"]) &&
        point(value["fallback"])))
  );
}
function ids(value: unknown): boolean {
  return Array.isArray(value) && value.every(id);
}
function order(value: unknown): boolean {
  return typeof value === "string" && isOrderKey(value);
}
function version(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}
function address(value: unknown): boolean {
  if (!record(value) || !id(value["field"]) || value["field"].includes("/")) return false;
  if (id(value["edgeId"])) return value["nodeId"] === undefined && value["partId"] === undefined;
  return (
    id(value["nodeId"]) &&
    value["edgeId"] === undefined &&
    (value["partId"] === undefined || (id(value["partId"]) && !value["partId"].includes("/")))
  );
}

/** Internal validation of operation shapes before typed dispatch. [R-24] */
export function validOperation(value: unknown): value is Op {
  if (!record(value)) return false;
  switch (value["op"]) {
    case "node.add": {
      const n = value["node"];
      return (
        record(n) &&
        id(n["id"]) &&
        id(n["type"]) &&
        version(n["v"]) &&
        (n["parentId"] === null || id(n["parentId"])) &&
        order(n["order"]) &&
        pose(n["pose"]) &&
        props(n["props"]) &&
        texts(n["texts"]) &&
        ids(n["assetIds"]) &&
        (n["createdBy"] === undefined || id(n["createdBy"])) &&
        (n["locked"] === undefined || typeof n["locked"] === "boolean")
      );
    }
    case "node.place":
      return (
        id(value["id"]) &&
        (value["parentId"] === null || id(value["parentId"])) &&
        order(value["order"]) &&
        (value["pose"] === undefined || pose(value["pose"]))
      );
    case "node.lock":
      return id(value["id"]) && typeof value["locked"] === "boolean";
    case "node.remove":
    case "edge.remove":
      return id(value["id"]);
    case "node.assets":
      return id(value["id"]) && ids(value["assetIds"]);
    case "asset.attach":
      return id(value["assetId"]);
    case "edge.put":
      return (
        id(value["id"]) &&
        id(value["type"]) &&
        version(value["v"]) &&
        endpoint(value["a"]) &&
        endpoint(value["b"]) &&
        order(value["order"]) &&
        props(value["props"]) &&
        (value["texts"] === undefined || texts(value["texts"]))
      );
    case "field.set":
    case "field.unset":
      return (
        (value["target"] === "node" || value["target"] === "edge") &&
        id(value["id"]) &&
        Array.isArray(value["path"]) &&
        value["path"].length > 0 &&
        value["path"].every(id) &&
        (value["op"] === "field.unset" || json(value["value"]))
      );
    case "text.replaceIf":
      return (
        address(value["at"]) &&
        typeof value["text"] === "string" &&
        typeof value["expectedHash"] === "string" &&
        value["expectedHash"].length === 64 &&
        /^[a-f0-9]{64}$/.test(value["expectedHash"])
      );
    case "text.edit":
      return (
        address(value["at"]) &&
        (value["engine"] === "yjs-v1" || value["engine"] === "ot-v1") &&
        typeof value["base"] === "string" &&
        typeof value["data"] === "string"
      );
    case "domain.run":
    case "history.undo":
    case "history.redo":
      return true;
    default:
      return false;
  }
}

/** Internal best-effort target identity for malformed-operation diagnostics. */
export function operationId(value: unknown): string | undefined {
  if (!record(value)) return undefined;
  if (id(value["id"])) return value["id"];
  if (id(value["assetId"])) return value["assetId"];
  if (record(value["node"]) && id(value["node"]["id"])) return value["node"]["id"];
  if (record(value["at"])) {
    const at = value["at"];
    if (id(at["nodeId"])) return at["nodeId"];
    if (id(at["edgeId"])) return at["edgeId"];
  }
  return undefined;
}
