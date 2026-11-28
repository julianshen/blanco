import { isOrderKey, keyBetween } from "@blanco/model";
import type { Id, JsonValue, Op, OrderKey, Scene, SceneNode } from "@blanco/model";
import type { DomainRules, FieldIssue, RuleContext, RulePlan } from "@blanco/rules";
import { sequenceShapes } from "./shapes";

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
  if (at === "first" || at === "last") return Object.keys(input).length === 1 ? { at } : null;
  if (at === "before" || at === "after") {
    const id = input["id"];
    return Object.keys(input).length === 2 && typeof id === "string" && id.length > 0
      ? { at, id }
      : null;
  }
  if (at === "key") {
    const order = input["order"];
    return Object.keys(input).length === 2 && typeof order === "string" && isOrderKey(order)
      ? { at, order }
      : null;
  }
  return null;
}

function isEvent(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.sequence.event";
}

function isFragment(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.sequence.fragment";
}

function isParticipant(node: SceneNode | undefined): node is SceneNode {
  return node?.type === "blanco.sequence.participant";
}

// [draft] Direct fragments occupy one slot in their containing timeline.
function timelineSiblings(scene: Scene, fragmentId: Id | null): SceneNode[] {
  return scene.nodes
    .filter((n) => (isEvent(n) || isFragment(n)) && n.parentId === fragmentId)
    .sort((a, b) =>
      a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

function timelinePath(
  byId: ReadonlyMap<Id, SceneNode>,
  node: SceneNode,
): { order: OrderKey; id: Id }[] {
  const path: { order: OrderKey; id: Id }[] = [];
  const seen = new Set<Id>();
  let cur: SceneNode | undefined = node;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.push({ order: cur.order, id: cur.id });
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  path.reverse();
  return path;
}

function timelineCompare(byId: ReadonlyMap<Id, SceneNode>, a: SceneNode, b: SceneNode): number {
  const pa = timelinePath(byId, a);
  const pb = timelinePath(byId, b);
  const len = Math.min(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const sa = pa[i];
    const sb = pb[i];
    if (!sa || !sb) break;
    if (sa.order < sb.order) return -1;
    if (sa.order > sb.order) return 1;
    if (sa.id < sb.id) return -1;
    if (sa.id > sb.id) return 1;
  }
  return pa.length - pb.length;
}

function computePlacement(
  scene: Scene,
  event: SceneNode,
  fragmentId: Id | null,
  position: OrderAnchor,
):
  | { order: OrderKey; between: { after: Id | null; before: Id | null } }
  | "noop"
  | { error: string } {
  const siblings = timelineSiblings(scene, fragmentId).filter((n) => n.id !== event.id);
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
    const order = position.order;
    const nextIdx = siblings.findIndex(
      (n) => n.order > order || (n.order === order && n.id > event.id),
    );
    before = nextIdx >= 0 ? (siblings[nextIdx]?.id ?? null) : null;
    after =
      nextIdx >= 0
        ? (siblings[nextIdx - 1]?.id ?? null)
        : (siblings[siblings.length - 1]?.id ?? null);
    if (event.parentId === fragmentId && event.order === order) return "noop";
    return { order, between: { after, before } };
  }

  if (event.parentId === fragmentId) {
    const currentSiblings = timelineSiblings(scene, fragmentId);
    const curIdx = currentSiblings.findIndex((n) => n.id === event.id);
    const curAfter = currentSiblings[curIdx - 1]?.id ?? null;
    const curBefore = currentSiblings[curIdx + 1]?.id ?? null;
    if (curAfter === after && curBefore === before) return "noop";
  }

  const lo = after ? (siblings.find((n) => n.id === after)?.order ?? null) : null;
  const hi = before ? (siblings.find((n) => n.id === before)?.order ?? null) : null;
  const key = keyBetween(lo, hi);
  if (!key.ok) return { error: `Cannot place event: ${key.reason}` };
  return { order: key.value, between: { after, before } };
}

const PLUGIN_ID = "blanco.sequence";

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
      const supported =
        collection === "nodes" && sequenceShapes.some((shape) => shape.type === type);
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

/** U-06 product p19 / arch p21. [draft] Pure UML sequence diagram rules. */
export function createSequenceRules(): DomainRules {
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
            message: "Role cannot reorder sequence events",
            requestId: "sequence",
            retryable: false,
          },
        };
      }
      if (command !== "blanco.sequence.reorder") {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown sequence command ${command}`,
            requestId: "sequence",
            retryable: false,
          },
        };
      }
      if (!isRecord(input) || Object.keys(input).length !== 3) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid reorder input",
            requestId: "sequence",
            retryable: false,
          },
        };
      }
      const eventId = input["eventId"];
      const fragmentId = input["fragmentId"];
      const position = parseAnchor(input["position"]);
      if (
        typeof eventId !== "string" ||
        eventId.length === 0 ||
        !(fragmentId === null || (typeof fragmentId === "string" && fragmentId.length > 0)) ||
        !position
      ) {
        return {
          ok: false,
          problem: {
            code: "VALIDATION",
            message: "Invalid reorder input",
            requestId: "sequence",
            retryable: false,
          },
        };
      }

      const event = context.scene.nodes.find((n) => n.id === eventId);
      if (!isEvent(event)) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown sequence event ${eventId}`,
            requestId: "sequence",
            retryable: false,
            affected: [eventId],
          },
        };
      }

      if (fragmentId !== null) {
        const frag = context.scene.nodes.find((n) => n.id === fragmentId);
        if (!isFragment(frag)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown fragment ${fragmentId}`,
              requestId: "sequence",
              retryable: false,
              affected: [fragmentId],
            },
          };
        }
      }

      const placement = computePlacement(context.scene, event, fragmentId, position);
      if (placement === "noop") {
        return { ok: true, value: { ops: [], privateWrites: [], warnings: [] } satisfies RulePlan };
      }
      if ("error" in placement) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: placement.error,
            requestId: "sequence",
            retryable: false,
            affected: [eventId],
          },
        };
      }

      const op: Op = {
        op: "node.place",
        id: event.id,
        parentId: fragmentId,
        order: placement.order,
        between: placement.between,
      };
      const ops: Op[] = [op];
      // [draft] The command selects a fragment, so it clears the old branch and selects no new one.
      if (event.parentId !== fragmentId && typeof event.props["branchId"] === "string") {
        ops.push({
          op: "field.set",
          target: "node",
          id: event.id,
          path: ["branchId"],
          value: null,
        });
      }
      return { ok: true, value: { ops, privateWrites: [], warnings: [] } satisfies RulePlan };
    },

    validateFinal(context: RuleContext, next: Scene): readonly FieldIssue[] {
      const issues = namespaceIssues(context.scene, next);
      const byId = new Map(next.nodes.map((n) => [n.id, n]));

      const previous = new Map(context.scene.nodes.map((n) => [n.id, n]));
      for (const node of next.nodes) {
        if (node.type === "blanco.sequence.activation") {
          const participant = node.props["participantId"];
          const start = node.props["startEventId"];
          const end = node.props["endEventId"];
          // [draft] An empty participant is a placeholder only for an activation with no endpoints.
          if (
            !(participant === "" && start === null && end === null) &&
            !(typeof participant === "string" && isParticipant(byId.get(participant)))
          ) {
            issues.push({
              path: ["nodes", node.id, "props", "participantId"],
              message: "Activation must reference a participant",
            });
          }
          const first = typeof start === "string" ? byId.get(start) : undefined;
          const last = typeof end === "string" ? byId.get(end) : undefined;
          if (
            (start !== null && !isEvent(first)) ||
            (end !== null && !isEvent(last)) ||
            (isEvent(first) && isEvent(last) && timelineCompare(byId, first, last) > 0)
          ) {
            issues.push({
              path: ["nodes", node.id, "props", "startEventId"],
              message: "Activation endpoints must reference events in timeline order",
            });
          }
        }
        if (!isEvent(node)) continue;
        const branch = node.props["branchId"];
        const container = node.parentId === null ? undefined : byId.get(node.parentId);
        const branches = container?.props["branches"];
        if (
          typeof branch === "string" &&
          (!isFragment(container) || !isRecord(branches) || !Object.hasOwn(branches, branch))
        ) {
          issues.push({
            path: ["nodes", node.id, "props", "branchId"],
            message: "Event branch must belong to its containing fragment",
          });
        }
        const before = previous.get(node.id);
        if (
          isEvent(before) &&
          before.parentId !== null &&
          (before.parentId !== node.parentId ||
            (typeof before.props["branchId"] === "string" && before.props["branchId"] !== branch))
        ) {
          issues.push({
            path: ["nodes", node.id, "parentId"],
            message: "Moving event out of a fragment branch changes its branch membership",
            severity: "warning",
          });
        }
        if (node.parentId !== null && !isFragment(byId.get(node.parentId))) {
          issues.push({
            path: ["nodes", node.id, "parentId"],
            message: "Sequence event parent must be null or a fragment",
          });
        }
        const fromId = node.props["fromParticipantId"];
        const toId = node.props["toParticipantId"];
        if (typeof fromId === "string" && !isParticipant(byId.get(fromId))) {
          issues.push({
            path: ["nodes", node.id, "props", "fromParticipantId"],
            message: "Event source must reference a participant",
          });
        }
        if (typeof toId === "string" && !isParticipant(byId.get(toId))) {
          issues.push({
            path: ["nodes", node.id, "props", "toParticipantId"],
            message: "Event target must reference a participant",
          });
        }

        const kind = node.props["kind"];
        const callEventId = node.props["callEventId"];
        if (kind === "return" && typeof callEventId === "string") {
          const callNode = byId.get(callEventId);
          if (!isEvent(callNode) || callNode.props["kind"] === "return") {
            issues.push({
              path: ["nodes", node.id, "props", "callEventId"],
              message: "Linked return must reference a call event",
            });
            continue;
          }
          if (timelineCompare(byId, node, callNode) <= 0) {
            issues.push({
              path: ["nodes", node.id, "order"],
              message: "A linked return cannot be ordered before its call",
            });
          }
        }
      }

      return issues;
    },

    onTargetRemoved() {
      return "free-endpoint";
    },
  };
}
