import {
  compareOrder,
  isOrderKey,
  type Id,
  type JsonValue,
  type Result,
  type SceneNode,
} from "@blanco/model";
import type { FieldIssue, ShapeDefinition } from "@blanco/rules";

export const TABLE_ENTITY = "table.entity";
export const TABLE_HEADER = 36;
export const FIELD_HEIGHT = 48;

/** [draft] Fields live by part ID in props.fields and display in fractional-key order. */
export interface TableField extends Readonly<Record<string, JsonValue>> {
  readonly partId: Id;
  readonly name: string;
  readonly type: string;
  readonly key: boolean;
  readonly order: string;
  readonly nullable?: boolean;
}

export function jsonRecord(
  value: JsonValue | undefined,
): value is Readonly<Record<string, JsonValue>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validPartId(value: unknown): value is Id {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    !value.includes("/") &&
    !["__proto__", "constructor", "prototype"].includes(value)
  );
}

function isField(value: JsonValue): value is TableField {
  return (
    jsonRecord(value) &&
    validPartId(value["partId"]) &&
    typeof value["name"] === "string" &&
    value["name"].trim().length > 0 &&
    typeof value["type"] === "string" &&
    value["type"].trim().length > 0 &&
    typeof value["key"] === "boolean" &&
    typeof value["order"] === "string" &&
    isOrderKey(value["order"]) &&
    (value["nullable"] === undefined || typeof value["nullable"] === "boolean")
  );
}

export function tableFields(node: SceneNode): readonly TableField[] {
  const fields = node.props["fields"];
  if (!jsonRecord(fields)) return [];
  return Object.values(fields)
    .filter(isField)
    .sort((a, b) =>
      compareOrder({ id: a.partId, order: a.order }, { id: b.partId, order: b.order }),
    );
}

export function fieldPortId(partId: Id, side: "left" | "right"): Id {
  return `${partId}:${side}`;
}

export function tableHeight(node: SceneNode, count: number): number {
  return Math.max(node.pose.h, TABLE_HEADER + count * FIELD_HEIGHT);
}

function validate(node: SceneNode, version: number): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (node.v !== version) issues.push({ path: ["v"], message: "Unsupported table version" });
  if (typeof node.texts["title"] !== "string" || !node.texts["title"].trim())
    issues.push({ path: ["texts", "title"], message: "Enter a table title" });
  const fields = node.props["fields"];
  if (!jsonRecord(fields))
    return [...issues, { path: ["props", "fields"], message: "Invalid table fields" }];
  const names = new Set<string>();
  const orders = new Set<string>();
  for (const [partId, field] of Object.entries(fields)) {
    const path = ["props", "fields", partId];
    if (
      !isField(field) ||
      field.partId !== partId ||
      (version === 2 && field.nullable === undefined)
    ) {
      issues.push({ path, message: "Invalid table field" });
      continue;
    }
    const name = field.name.trim();
    if (names.has(name))
      issues.push({ path: [...path, "name"], message: `Field name ${name} already exists` });
    if (orders.has(field.order))
      issues.push({ path: [...path, "order"], message: "Table field order keys must be unique" });
    names.add(name);
    orders.add(field.order);
  }
  return issues;
}

function migrateOne(node: SceneNode, from: number): Result<SceneNode> {
  if (from !== 1 || validate(node, 1).length) {
    return {
      ok: false,
      problem: {
        code: "INCOMPATIBLE_VERSION",
        message: "Cannot migrate this table",
        requestId: "table-migration",
        retryable: false,
        affected: [node.id],
      },
    };
  }
  const fields = Object.fromEntries(
    tableFields(node).map((field) => [
      field.partId,
      { ...field, nullable: field.nullable ?? false },
    ]),
  );
  return { ok: true, value: { ...node, v: 2, props: { ...node.props, fields } } };
}

export const tableEntity: ShapeDefinition = {
  type: TABLE_ENTITY,
  v: 1,
  defaults: () => ({
    pose: { x: 0, y: 0, w: 188, h: TABLE_HEADER + FIELD_HEIGHT, r: 0 },
    props: { fields: {} },
    texts: { title: "Table" },
  }),
  validate: (node) => validate(node, 1),
  migrateOne,
  accessibleName(node) {
    const title = node.texts["title"]?.trim();
    return title === undefined || title.length === 0 ? "Table" : title;
  },
  geometry: {
    bounds: (node) => ({
      x: 0,
      y: 0,
      w: node.pose.w,
      h: tableHeight(node, tableFields(node).length),
      r: 0,
    }),
    hitTest(node, local, tolerance) {
      return (
        local.x >= -tolerance &&
        local.x <= node.pose.w + tolerance &&
        local.y >= -tolerance &&
        local.y <= tableHeight(node, tableFields(node).length) + tolerance
      );
    },
    ports(node) {
      return tableFields(node).flatMap(({ partId }, index) => {
        const y = TABLE_HEADER + (index + 0.5) * FIELD_HEIGHT;
        return [
          { id: fieldPortId(partId, "left"), partId, at: { x: 0, y }, accepts: "in" },
          { id: fieldPortId(partId, "right"), partId, at: { x: node.pose.w, y }, accepts: "out" },
        ];
      });
    },
  },
  // The same final validation covers commands and raw props, including portable copies.
  fieldAccess: () => "writable",
};

/** [draft] Staged v2 definition for migration trials. The shipped manifest still registers v1. */
export const tableEntityV2: ShapeDefinition = {
  ...tableEntity,
  v: 2,
  validate: (node) => validate(node, 2),
};
