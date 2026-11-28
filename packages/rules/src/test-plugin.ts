import type { Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import type { DomainRules, ShapeDefinition } from "./contracts";

export function node(id: string, patch: Partial<SceneNode> = {}): SceneNode {
  return {
    id,
    type: "test.board.card",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    props: {},
    texts: {},
    assetIds: [],
    ...patch,
  };
}
export function edge(id: string, patch: Partial<SceneEdge> = {}): SceneEdge {
  return {
    id,
    type: "test.board.link",
    v: 1,
    order: "h",
    props: {},
    texts: {},
    a: { kind: "point", x: 0, y: 0 },
    b: { kind: "point", x: 1, y: 1 },
    ...patch,
  };
}
export function scene(patch: Partial<Scene> = {}): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "board",
    title: "",
    assets: [],
    edges: [],
    nodes: [node("col", { type: "test.board.column", props: { limit: 2 } }), node("card")],
    ...patch,
  };
}
export function shape(type: string, patch: Partial<ShapeDefinition> = {}): ShapeDefinition {
  return {
    type,
    v: 1,
    defaults: () => ({
      pose: node("x").pose,
      props: type === "test.board.column" ? { limit: 2 } : {},
      texts: {},
    }),
    validate: (n) =>
      n.props["title"] === 42 ? [{ path: ["title"], message: "Invalid title" }] : [],
    migrateOne: (n, from) => ({ ok: true, value: { ...n, v: from + 1 } }),
    geometry: {
      bounds: (n) => n.pose,
      hitTest: () => true,
      ports: () => [
        { id: "in", at: { x: 0, y: 0 }, accepts: "in" },
        { id: "out", at: { x: 1, y: 1 }, accepts: "out" },
      ],
    },
    accessibleName: (n) => n.id,
    fieldAccess: (path) =>
      path[0] === "limit" ? "command-only" : path[0] === "computed" ? "read-only" : "writable",
    ...patch,
  };
}
export function plugin(patch: Partial<DomainRules> = {}): DomainRules {
  return {
    pluginId: "test.board",
    version: "1",
    authorizeAndExpand: (ctx, command, input) => {
      if (
        command !== "test.board.move" ||
        !input ||
        typeof input !== "object" ||
        Array.isArray(input)
      )
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Bad command",
            requestId: "plugin",
            retryable: false,
          },
        };
      const id = typeof input["id"] === "string" ? input["id"] : "card";
      const parentId = typeof input["parentId"] === "string" ? input["parentId"] : null;
      const ops: Op[] = [{ op: "node.place", id, parentId, order: "h" }];
      if (typeof input["limit"] === "number")
        ops.push({
          op: "field.set",
          target: "node",
          id: "col",
          path: ["limit"],
          value: input["limit"],
        });
      const prior = ctx.readPrivate("counter");
      return {
        ok: true,
        value: {
          ops,
          privateWrites: [{ key: "counter", value: (typeof prior === "number" ? prior : 0) + 1 }],
          warnings: [],
        },
      };
    },
    validateFinal: (_ctx, next) =>
      next.nodes
        .filter((n) => n.type === "test.board.column")
        .flatMap((col) =>
          next.nodes.filter((n) => n.type === "test.board.card" && n.parentId === col.id).length >
          Number(col.props["limit"])
            ? [{ path: [col.id, "limit"], message: "Column full" }]
            : [],
        ),
    onTargetRemoved: (e) => (e.props["remove"] === true ? "remove-edge" : "free-endpoint"),
    ...patch,
  };
}
export function definitions(): ShapeDefinition[] {
  return [shape("test.board.column"), shape("test.board.card")];
}
