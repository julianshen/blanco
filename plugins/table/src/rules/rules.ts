import {
  keyBetween,
  type Id,
  type JsonValue,
  type ProblemCode,
  type Result,
  type Role,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import type { DomainRules, FieldIssue, RulePlan } from "@blanco/rules";
import {
  fieldPortId,
  jsonRecord,
  TABLE_ENTITY,
  tableEntity,
  tableFields,
  validPartId,
  type TableField,
} from "./shape";

export const TABLE_COMMANDS = {
  add: "table.addField",
  rename: "table.renameField",
  move: "table.moveField",
  remove: "table.removeField",
} as const;

type Command = (typeof TABLE_COMMANDS)[keyof typeof TABLE_COMMANDS];

const keysForCommand: Readonly<Record<Command, readonly string[]>> = {
  [TABLE_COMMANDS.add]: ["nodeId", "partId", "name", "type", "key"],
  [TABLE_COMMANDS.rename]: ["nodeId", "partId", "name"],
  [TABLE_COMMANDS.move]: ["nodeId", "partId", "direction"],
  [TABLE_COMMANDS.remove]: ["nodeId", "partId"],
};

function isCommand(command: string): command is Command {
  return Object.hasOwn(keysForCommand, command);
}

function fail(code: ProblemCode, message: string, id?: Id): Result<never> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "table",
      retryable: false,
      ...(id === undefined ? {} : { affected: [id] }),
    },
  };
}

function replaceFields(node: SceneNode, fields: readonly TableField[]): Result<RulePlan> {
  return {
    ok: true,
    value: {
      ops: [
        {
          op: "field.set",
          target: "node",
          id: node.id,
          path: ["fields"],
          value: Object.fromEntries(fields.map((field) => [field.partId, field])),
        },
      ],
      privateWrites: [],
      warnings: [],
    },
  };
}

function fieldIsConnected(scene: Scene, nodeId: Id, partId: Id): boolean {
  return scene.edges.some(({ a, b }) =>
    [a, b].some(
      (end) =>
        end.kind === "bound" &&
        end.target === nodeId &&
        (end.portId === fieldPortId(partId, "left") || end.portId === fieldPortId(partId, "right")),
    ),
  );
}

/** [draft] Names are case-sensitive after trimming. New fields append and moves swap adjacent order keys. */
export function planTableCommand(
  scene: Scene,
  role: Role,
  command: string,
  input: JsonValue,
): Result<RulePlan> {
  if (role === "viewer" || role === "commenter")
    return fail("PERMISSION_DENIED", "Role cannot edit table fields");
  if (!isCommand(command)) return fail("NOT_FOUND", "Unknown table command");
  const allowed = keysForCommand[command];
  if (
    !jsonRecord(input) ||
    Object.keys(input).length !== allowed.length ||
    !allowed.every((key) => Object.hasOwn(input, key))
  )
    return fail("VALIDATION", "Invalid table command input");
  const nodeId = input["nodeId"],
    partId = input["partId"];
  if (typeof nodeId !== "string" || !validPartId(partId))
    return fail("VALIDATION", "Invalid table or field ID");
  const node = scene.nodes.find(({ id, type }) => id === nodeId && type === TABLE_ENTITY);
  if (!node) return fail("NOT_FOUND", "Table is unavailable", nodeId);
  if (tableEntity.validate(node).length)
    return fail("VALIDATION", "Table fields are invalid", nodeId);
  const fields = tableFields(node);
  const index = fields.findIndex((field) => field.partId === partId);
  const current = fields[index];

  if (command === TABLE_COMMANDS.add || command === TABLE_COMMANDS.rename) {
    const name = typeof input["name"] === "string" ? input["name"].trim() : "";
    if (!name) return fail("VALIDATION", "Enter a field name", nodeId);
    if (fields.some((field) => field.partId !== partId && field.name.trim() === name))
      return fail("RULE_VIOLATION", `Field name ${name} already exists`, nodeId);
    if (command === TABLE_COMMANDS.rename) {
      if (!current) return fail("NOT_FOUND", "Field is unavailable", nodeId);
      if (current.name === name)
        return fail("RULE_VIOLATION", "Field name has not changed", nodeId);
      return replaceFields(
        node,
        fields.map((field) => (field.partId === partId ? { ...field, name } : field)),
      );
    }
    if (current) return fail("ID_REUSE", "Field ID already exists", nodeId);
    const type = typeof input["type"] === "string" ? input["type"].trim() : "";
    const key = input["key"];
    if (!type || typeof key !== "boolean")
      return fail("VALIDATION", "Enter a field type and key flag", nodeId);
    const order = keyBetween(fields.at(-1)?.order ?? null, null);
    if (!order.ok) return fail("RULE_VIOLATION", "Table field order is unavailable", nodeId);
    return replaceFields(node, [...fields, { partId, name, type, key, order: order.value }]);
  }

  if (!current) return fail("NOT_FOUND", "Field is unavailable", nodeId);
  if (command === TABLE_COMMANDS.remove) {
    if (fieldIsConnected(scene, nodeId, partId))
      return fail("RULE_VIOLATION", "Remove the connected relationships first", nodeId);
    return replaceFields(
      node,
      fields.filter((field) => field.partId !== partId),
    );
  }
  const direction = input["direction"];
  if (direction !== "up" && direction !== "down")
    return fail("VALIDATION", "Choose Move up or Move down", nodeId);
  const neighbour = fields[index + (direction === "up" ? -1 : 1)];
  if (!neighbour)
    return fail(
      "RULE_VIOLATION",
      direction === "up" ? "Already the first field" : "Already the last field",
      nodeId,
    );
  return replaceFields(
    node,
    fields.map((field) => {
      if (field.partId === partId) return { ...field, order: neighbour.order };
      if (field.partId === neighbour.partId) return { ...field, order: current.order };
      return field;
    }),
  );
}

export function createTableRules(): DomainRules {
  return {
    pluginId: "table",
    version: "1.0.0",
    authorizeAndExpand: ({ scene, role }, command, input) =>
      planTableCommand(scene, role, command, input),
    validateFinal({ scene: before }, next) {
      const issues: FieldIssue[] = [];
      const nodes = new Map(next.nodes.map((node) => [node.id, node]));
      const portSets = new Map(
        next.nodes
          .filter(({ type }) => type === TABLE_ENTITY)
          .map((node) => [node.id, new Set(tableEntity.geometry.ports(node).map(({ id }) => id))]),
      );
      const oldTypes = new Map(
        [...before.nodes, ...before.edges].map(({ id, type }) => [id, type]),
      );
      const owns = (type: string): boolean => type.startsWith("table.");
      for (const [collection, records] of [
        ["nodes", next.nodes],
        ["edges", next.edges],
      ] as const) {
        for (const { id, type } of records) {
          const old = oldTypes.get(id);
          if (old === type) continue;
          if (
            (owns(type) && (collection !== "nodes" || type !== TABLE_ENTITY)) ||
            (old !== undefined && (owns(old) || owns(type)))
          )
            issues.push({
              path: [collection, id, "type"],
              message: "Unsupported table type change",
            });
        }
      }
      for (const edge of next.edges) {
        for (const side of ["a", "b"] as const) {
          const end = edge[side];
          if (end.kind !== "bound" || nodes.get(end.target)?.type !== TABLE_ENTITY) continue;
          if (!portSets.get(end.target)?.has(end.portId))
            issues.push({
              path: ["edges", edge.id, side],
              message: "A relationship targets a removed table field",
            });
        }
      }
      return issues;
    },
    onTargetRemoved: () => "free-endpoint",
  };
}
