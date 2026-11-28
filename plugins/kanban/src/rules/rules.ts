import { keyBetween } from "@blanco/model";
import type { Id, JsonValue, Op, OrderKey, Scene, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { kanbanShapes } from "./shapes";

export interface KanbanRulesOptions {
  readonly hardWip: boolean;
}

type OrderAnchor =
  | { readonly at: "first" }
  | { readonly at: "last" }
  | { readonly at: "before"; readonly id: Id }
  | { readonly at: "after"; readonly id: Id }
  | { readonly at: "key"; readonly order: OrderKey };

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function parseAnchor(input: unknown): OrderAnchor | null {
  if (!isRecord(input)) return null;
  const at = input["at"];
  if (at === "first" || at === "last") return { at };
  if (at === "before" || at === "after") {
    const id = input["id"];
    return typeof id === "string" ? { at, id } : null;
  }
  if (at === "key") {
    const order = input["order"];
    return typeof order === "string" ? { at, order } : null;
  }
  return null;
}

function columnCards(scene: Scene, columnId: Id): SceneNode[] {
  return scene.nodes
    .filter((n) => n.type === "blanco.kanban.card" && n.parentId === columnId)
    .sort((a, b) =>
      a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

function computePlacement(
  scene: Scene,
  card: SceneNode,
  columnId: Id,
  position: OrderAnchor,
):
  | { order: OrderKey; between: { after: Id | null; before: Id | null } }
  | "noop"
  | { error: string } {
  const siblings = columnCards(scene, columnId).filter((n) => n.id !== card.id);
  let after: Id | null = null;
  let before: Id | null = null;
  if (position.at === "first") {
    before = siblings[0]?.id ?? null;
  } else if (position.at === "last") {
    after = siblings[siblings.length - 1]?.id ?? null;
  } else if (position.at === "before") {
    const idx = siblings.findIndex((n) => n.id === position.id);
    if (idx < 0) return { error: `Unknown anchor ${position.id}` };
    before = siblings[idx]?.id ?? null;
    after = idx > 0 ? (siblings[idx - 1]?.id ?? null) : null;
  } else if (position.at === "after") {
    const idx = siblings.findIndex((n) => n.id === position.id);
    if (idx < 0) return { error: `Unknown anchor ${position.id}` };
    after = siblings[idx]?.id ?? null;
    before = idx + 1 < siblings.length ? (siblings[idx + 1]?.id ?? null) : null;
  } else {
    // key anchor: place by explicit key; derive neighbours from sorted siblings
    const order = position.order;
    const nextIdx = siblings.findIndex(
      (n) => n.order > order || (n.order === order && n.id > card.id),
    );
    before = nextIdx >= 0 ? (siblings[nextIdx]?.id ?? null) : null;
    after =
      nextIdx >= 0
        ? (siblings[nextIdx - 1]?.id ?? null)
        : (siblings[siblings.length - 1]?.id ?? null);
    if (card.parentId === columnId && card.order === order) return "noop";
    return { order, between: { after, before } };
  }

  if (card.parentId === columnId) {
    const currentSiblings = columnCards(scene, columnId);
    const curIdx = currentSiblings.findIndex((n) => n.id === card.id);
    const curAfter = currentSiblings[curIdx - 1]?.id ?? null;
    const curBefore = currentSiblings[curIdx + 1]?.id ?? null;
    if (curAfter === after && curBefore === before) return "noop";
  }

  const lo = after ? (siblings.find((n) => n.id === after)?.order ?? null) : null;
  const hi = before ? (siblings.find((n) => n.id === before)?.order ?? null) : null;
  const key = keyBetween(lo, hi);
  if (!key.ok) return { error: `Cannot place card: ${key.reason}` };
  return { order: key.value, between: { after, before } };
}

function affectedColumnIds(scene: Scene, affected: readonly Id[]): Set<Id> {
  const ids = new Set<Id>();
  const nodeById = new Map(scene.nodes.map((n) => [n.id, n]));
  for (const id of affected) {
    const n = nodeById.get(id);
    if (!n) continue;
    if (n.type === "blanco.kanban.column") ids.add(n.id);
    if (n.type === "blanco.kanban.card" && n.parentId) ids.add(n.parentId);
  }
  return ids;
}

const PLUGIN_ID = "blanco.kanban";

function namespaceIssues(before: Scene, next: Scene): FieldIssue[] {
  const owned = (type: string): boolean => type.startsWith(`${PLUGIN_ID}.`);
  const originalTypes = new Map(
    [...before.nodes, ...before.edges].map(({ id, type }) => [id, type]),
  );
  const issues: FieldIssue[] = [];
  for (const collection of ["nodes", "edges"] as const) {
    for (const { id, type } of next[collection]) {
      const previous = originalTypes.get(id);
      // [draft] No type conversion is defined for this plugin. Keep the existing representation.
      if (previous !== undefined && previous !== type && (owned(previous) || owned(type))) {
        issues.push({
          path: [collection, id, "type"],
          message: "Cannot change a plugin object's type in place",
        });
      }
      if (!owned(type)) continue;
      const supported = collection === "nodes" && kanbanShapes.some((shape) => shape.type === type);
      if (!supported) {
        issues.push({
          path: [collection, id, "type"],
          message: `Unsupported ${PLUGIN_ID} type ${type}`,
        });
      }
    }
  }
  return issues;
}

export function createKanbanRules(options: KanbanRulesOptions): DomainRules {
  return {
    pluginId: PLUGIN_ID,
    version: "1.0.0",

    authorizeAndExpand(
      context: RuleContext,
      command: string,
      input: JsonValue,
    ): ReturnType<DomainRules["authorizeAndExpand"]> {
      if (context.role === "viewer" || context.role === "commenter") {
        return {
          ok: false,
          problem: {
            code: "PERMISSION_DENIED",
            message: "Role cannot move Kanban cards",
            requestId: "kanban",
            retryable: false,
          },
        };
      }
      if (command !== "blanco.kanban.move") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown kanban command ${command}`,
            requestId: "kanban",
            retryable: false,
          },
        };
      }
      if (!isRecord(input)) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid move input",
            requestId: "kanban",
            retryable: false,
          },
        };
      }
      const cardId = input["cardId"];
      const columnId = input["columnId"];
      const position = parseAnchor(input["position"]);
      if (typeof cardId !== "string" || typeof columnId !== "string" || !position) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid move input",
            requestId: "kanban",
            retryable: false,
          },
        };
      }
      const card = context.scene.nodes.find((n) => n.id === cardId);
      const column = context.scene.nodes.find((n) => n.id === columnId);
      if (card?.type !== "blanco.kanban.card") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown card ${cardId}`,
            requestId: "kanban",
            retryable: false,
            affected: [cardId],
          },
        };
      }
      if (column?.type !== "blanco.kanban.column") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown column ${columnId}`,
            requestId: "kanban",
            retryable: false,
            affected: [columnId],
          },
        };
      }

      const placement = computePlacement(context.scene, card, columnId, position);
      if (placement === "noop") {
        return { ok: true, value: { ops: [], privateWrites: [], warnings: [] } satisfies RulePlan };
      }
      if ("error" in placement) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: placement.error,
            requestId: "kanban",
            retryable: false,
            affected: [cardId],
          },
        };
      }
      const op: Op = {
        op: "node.place",
        id: cardId,
        parentId: columnId,
        order: placement.order,
        pose: card.pose,
        between: placement.between,
      };
      return { ok: true, value: { ops: [op], privateWrites: [], warnings: [] } satisfies RulePlan };
    },

    validateFinal(
      context: RuleContext,
      next: Scene,
      affected: readonly Id[],
    ): readonly FieldIssue[] {
      const issues = namespaceIssues(context.scene, next);
      const nodeById = new Map(next.nodes.map((n) => [n.id, n]));
      for (const node of next.nodes) {
        if (node.type === "blanco.kanban.card") {
          const parent = node.parentId ? nodeById.get(node.parentId) : undefined;
          if (parent?.type !== "blanco.kanban.column") {
            issues.push({
              path: ["nodes", node.id, "parentId"],
              message: "Kanban card parent must be a column",
            });
          }
        }
        if (node.type === "blanco.kanban.column") {
          const parent = node.parentId ? nodeById.get(node.parentId) : undefined;
          if (parent?.type !== "blanco.kanban.board") {
            issues.push({
              path: ["nodes", node.id, "parentId"],
              message: "Kanban column parent must be a board",
            });
          }
        }
      }

      const columnsToCheck = affectedColumnIds(next, affected);
      for (const columnId of columnsToCheck) {
        const column = nodeById.get(columnId);
        if (column?.type !== "blanco.kanban.column") continue;
        const limit = column.props["wipLimit"];
        if (typeof limit !== "number") continue;
        const count = next.nodes.filter(
          (n) => n.type === "blanco.kanban.card" && n.parentId === columnId,
        ).length;
        if (count > limit) {
          issues.push({
            path: ["nodes", columnId, "props", "wipLimit"],
            message: `WIP limit exceeded: ${String(count)} > ${String(limit)}`,
            ...(options.hardWip ? {} : { severity: "warning" as const }),
          });
        }
      }
      return issues;
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
