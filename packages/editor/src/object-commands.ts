import {
  compareOrder,
  isLinkableType,
  LIMITS,
  parseObjectLink,
  validateScene,
} from "@blanco/model";
import type {
  Endpoint,
  JsonValue,
  Op,
  Point,
  Pose,
  Result,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import {
  composeTransforms,
  connectorPath,
  gridStep,
  pointsBounds,
  poseBounds,
  unionBounds,
  poseToTransform,
  snapGridEndpoint,
  snapGridPoint,
  type Bounds,
  type Transform,
} from "@blanco/geometry";
import { removalOps } from "@blanco/rules";
import type { Receipt } from "@blanco/session";
import { adjacentPlacement, adjacentDirections, quickAddName } from "./adjacent-placement";
import { copiedNodeIds, copiedEdges } from "./copy-selection";
import { endpointPosition, resolveConnectorEndpoints } from "./connector-routing";
import { tidyLine, tidyPoses } from "./tidy";
import { movedPoses } from "./alignment";
import { adoptionTarget, MIN_RESIZE_SIZE } from "./select-transform";
import { freeInsertPose, sectionInsertPose } from "./insert-placement";
import { fitCamera } from "./camera-fit";
import type { Camera, CommandContext, CommandDefinition, CommandOutcome } from "./contracts";
import {
  CommandError,
  failed,
  record,
  string,
  number,
  point,
  strings,
  textMap,
  pose,
  endpoint,
  key,
  nodesFor,
  world,
  convertPose,
  translated,
  snapPlacement,
  box,
  placed,
  siblings,
  lastKey,
  locked,
  roots,
  translatedWorld,
  localPoseWorld,
} from "./object-command-data";

interface Plan {
  ops: Op[];
  affected: string[];
  skipped: string[];
  selection?: string[];
  camera?: Camera;
  copySeals?: ReadonlySet<string>;
}
const DESCRIPTIONS = {
  "core.node.quickAdd": "Add adjacent object",
  "core.node.create": "Create object",
  "core.node.move": "Move objects",
  "core.node.stepSize": "Resize objects",
  "core.node.setPose": "Set object pose",
  "core.node.reparent": "Reparent object",
  "core.node.delete": "Delete objects",
  "core.node.duplicate": "Duplicate objects",
  "core.group.create": "Group objects",
  "core.group.dissolve": "Ungroup objects",
  "core.arrange.tidy": "Set spacing",
  "core.arrange.align": "Align objects",
  "core.arrange.distribute": "Distribute objects",
  "core.arrange.order": "Reorder objects",
  "core.lock.set": "Set object locks",
  "core.edge.connect": "Connect objects",
  "core.edge.reattach": "Reattach connection endpoints",
  "core.edge.delete": "Delete connections",
  "core.field.set": "Set property",
  "core.field.unset": "Unset property",
  "core.paste.stickies": "Paste sticky notes",
  "core.template.insert": "Insert template",
} as const;
type CommandId = keyof typeof DESCRIPTIONS;
function isCommand(id: string): id is CommandId {
  return Object.hasOwn(DESCRIPTIONS, id);
}
function writable(context: CommandContext): void {
  if (
    context.session.role === "viewer" ||
    context.session.role === "commenter" ||
    context.session.status().kind === "read-only"
  )
    throw new CommandError("Session is read-only", "RULE_VIOLATION");
}
function nodeLabel(context: CommandContext | undefined, node: SceneNode): string {
  const shape = context?.shape(node.type);
  return shape?.v === node.v ? shape.accessibleName(node) : node.id;
}
function requireUnlocked(
  scene: Scene,
  nodes: readonly SceneNode[],
  context?: CommandContext,
): void {
  const labels = nodes.filter((n) => locked(scene, n)).map((n) => nodeLabel(context, n));
  if (labels.length)
    throw new CommandError(`Locked objects: ${labels.join(", ")}`, "RULE_VIOLATION");
}
function makeNode(
  context: CommandContext,
  type: string,
  input: Readonly<Record<string, JsonValue>>,
  parentId: string | null,
  order: string,
): SceneNode {
  const shape = context.shape(type);
  if (!shape) throw new CommandError(`Unknown shape ${type}`, "NOT_FOUND");
  const defaults = shape.defaults();
  const node: SceneNode = {
    id: context.newId(),
    type,
    v: shape.v,
    parentId,
    order,
    pose: input["pose"] === undefined ? defaults.pose : pose(input["pose"], defaults.pose),
    props: { ...defaults.props, ...(input["props"] === undefined ? {} : record(input["props"])) },
    texts: { ...defaults.texts, ...(input["texts"] === undefined ? {} : textMap(input["texts"])) },
    assetIds: [],
  };
  const issues = shape.validate(node);
  if (issues.length) throw new CommandError(issues.map((i) => i.message).join("; "));
  return node;
}
function selected(scene: Scene, input: Readonly<Record<string, JsonValue>>): SceneNode[] {
  const ids = strings(input["ids"]);
  if (!ids.length) throw new CommandError("Choose at least one object", "RULE_VIOLATION");
  return nodesFor(scene, ids);
}
function parseFragment(value: JsonValue | undefined, scene: Scene): Scene {
  const f = record(value);
  if (!Array.isArray(f["nodes"]) || !Array.isArray(f["edges"]))
    throw new CommandError("Template requires nodes and edges");
  const nodes = f["nodes"].map((v) => {
    const n = record(v);
    const parent = n["parentId"];
    if (parent !== null && typeof parent !== "string")
      throw new CommandError("Invalid fragment parent");
    const version = number(n["v"]);
    if (!Number.isInteger(version) || version < 1) throw new CommandError("Invalid version");
    const lock = n["locked"];
    if (lock !== undefined && typeof lock !== "boolean") throw new CommandError("Invalid lock");
    return {
      id: string(n["id"]),
      type: string(n["type"]),
      v: version,
      parentId: parent,
      order: string(n["order"]),
      pose: pose(n["pose"]),
      props: record(n["props"]),
      texts: textMap(n["texts"]),
      assetIds: strings(n["assetIds"]),
      ...(lock === undefined ? {} : { locked: lock }),
    };
  });
  const edges = f["edges"].map((v) => {
    const e = record(v);
    const version = number(e["v"]);
    if (!Number.isInteger(version) || version < 1) throw new CommandError("Invalid version");
    return {
      id: string(e["id"]),
      type: string(e["type"]),
      v: version,
      order: string(e["order"]),
      a: endpoint(e["a"]),
      b: endpoint(e["b"]),
      props: record(e["props"]),
      texts: textMap(e["texts"]),
    };
  });
  const fragment = { ...scene, nodes, edges };
  // Outside edge targets are allowed and become free endpoints during copying.
  const ids = new Set(nodes.map((n) => n.id));
  const checked = {
    ...fragment,
    edges: edges.map((e) => ({ ...e, a: freeOutside(e.a, ids), b: freeOutside(e.b, ids) })),
  };
  const defects = validateScene(checked);
  if (defects.length) throw new CommandError(defects.map((d) => d.detail).join("; "));
  return fragment;
}
function freeOutside(e: Endpoint, ids: ReadonlySet<string>): Endpoint {
  return e.kind === "bound" && !ids.has(e.target) ? { kind: "point", ...e.fallback } : e;
}
function insertionParent(context: CommandContext, scene: Scene, centre: Point): string | null {
  return (
    context.view.groupPath.at(-1) ??
    adoptionTarget(scene, centre, null, (node) => box(context, scene, node))?.id ??
    null
  );
}

function copyPlacement(
  context: CommandContext,
  source: Scene,
  nodes: readonly SceneNode[],
  edges: readonly SceneEdge[],
  parents: ReadonlySet<string | null>,
  duplicate: boolean,
  target?: { readonly at?: Point; readonly visible?: Bounds },
): { delta: Point; camera?: Camera } {
  const ends = pointsBounds(
    edges.flatMap(({ a, b }) => [a, b].map((e) => (e.kind === "bound" ? e.fallback : e))),
  );
  const bounds = unionBounds([
    ...nodes.map((n) => box(context, source, n)),
    ...(ends ? [ends] : []),
  ]);
  if (!bounds) throw new CommandError("Empty selection");
  const { zoom, offsetX, offsetY } = context.view.camera;
  const viewport = context.viewport;
  const viewVisible = viewport && {
    minX: -offsetX / zoom,
    minY: -offsetY / zoom,
    maxX: (viewport.width - offsetX) / zoom,
    maxY: (viewport.height - offsetY) / zoom,
  };
  const visible = target?.visible ?? viewVisible;
  const w = Math.max(1, bounds.maxX - bounds.minX),
    h = Math.max(1, bounds.maxY - bounds.minY);
  let p: Point;
  if (duplicate) {
    p = { x: bounds.minX + gridStep, y: bounds.minY + gridStep };
  } else {
    const scene = context.session.snapshot().scene;
    const occupied = scene.nodes
      .filter((n) => parents.has(n.parentId))
      .map((n) => box(context, scene, n));
    // A paste is centred on the pointer, or on the usable view when the pointer is elsewhere.
    const targetVisible = target?.visible;
    const at =
      target?.at ??
      (targetVisible
        ? {
            x: (targetVisible.minX + targetVisible.maxX) / 2,
            y: (targetVisible.minY + targetVisible.maxY) / 2,
          }
        : undefined);
    const x = at
      ? at.x - w / 2
      : visible
        ? Math.max(visible.minX, Math.min(bounds.minX, visible.maxX - w))
        : bounds.minX;
    const y = at
      ? at.y - h / 2
      : visible
        ? Math.max(visible.minY, Math.min(bounds.minY, visible.maxY - h))
        : bounds.minY;
    const origin = context.view.grid?.snap ? snapGridPoint({ x, y }) : { x, y };
    p = freeInsertPose(scene, {
      parentId: null,
      ...(context.view.grid?.snap ? { step: gridStep } : {}),
      centre: { x: origin.x + w / 2, y: origin.y + h / 2 },
      size: { w, h },
      occupied,
      ...(visible ? { visible } : {}),
    });
  }
  const delta = { x: p.x - bounds.minX, y: p.y - bounds.minY };
  if (
    viewport &&
    visible &&
    (p.x < visible.minX || p.y < visible.minY || p.x + w > visible.maxX || p.y + h > visible.maxY)
  ) {
    return {
      delta,
      camera: fitCamera({ minX: p.x, minY: p.y, maxX: p.x + w, maxY: p.y + h }, viewport, zoom),
    };
  }
  return { delta };
}

function copyPlan(
  context: CommandContext,
  source: Scene,
  ids: readonly string[],
  edgeIds: readonly string[],
  offset: Point | null,
  destination: Scene,
  template: boolean,
  sameBoard: boolean,
  placementTarget?: { readonly at?: Point; readonly visible?: Bounds },
): Plan {
  const chosen = copiedNodeIds(source, ids);
  const remaining = nodesFor(source, [...chosen]);
  const ordered: SceneNode[] = [];
  const emitted = new Set<string>();
  while (remaining.length) {
    const index = remaining.findIndex(
      (n) => n.parentId === null || !chosen.has(n.parentId) || emitted.has(n.parentId),
    );
    if (index < 0) throw new CommandError("Fragment parent cycle");
    const n = remaining.splice(index, 1)[0];
    if (n) {
      ordered.push(n);
      emitted.add(n.id);
    }
  }
  const placeholder = ordered.find((node) => !context.shape(node.type));
  if (placeholder) throw new CommandError(`${placeholder.type} is not installed`, "RULE_VIOLATION");

  const edges = copiedEdges(source, chosen, edgeIds, (type) => context.shape(type)).sort(
    compareOrder,
  );
  const currentGroup =
    template &&
    placementTarget?.at &&
    ordered.length > 0 &&
    !ordered.some((n) => n.type === "core.section")
      ? insertionParent(context, destination, placementTarget.at)
      : (context.view.groupPath.at(-1) ?? null);
  const parents = new Set(
    ordered.filter((n) => n.parentId === null || !chosen.has(n.parentId)).map((n) => n.parentId),
  );
  const placement = offset
    ? { delta: offset }
    : copyPlacement(
        context,
        source,
        ordered,
        edges,
        template || !parents.size ? new Set([currentGroup]) : parents,
        !template,
        placementTarget,
      );
  const { delta } = placement;
  const remap = new Map(ordered.map((n) => [n.id, context.newId()]));
  for (const e of edges) remap.set(e.id, context.newId());
  const tails = new Map<string | null, string>();
  const lastDescendant = new Map<string, number>();
  for (const [index, n] of [...ordered.entries()].reverse()) {
    if (n.parentId !== null && chosen.has(n.parentId)) {
      const last = lastDescendant.get(n.id) ?? index;
      lastDescendant.set(n.parentId, Math.max(last, lastDescendant.get(n.parentId) ?? last));
    }
  }
  const sealAfter = new Map<string, string[]>();
  const copySeals = new Set<string>();
  const blockFor = new Map<string, Op[]>();
  const blocks: Op[][] = [];
  const destinationIds = new Set(destination.nodes.map(({ id }) => id));
  const internalLinks = new Map<string, string>();
  const copiedProps = (node: SceneNode, id: string): SceneNode["props"] => {
    if (!isLinkableType(node.type)) return node.props;
    const link = parseObjectLink(node.props["link"]);
    if (link?.kind !== "node") return node.props;
    const target = chosen.has(link.id) ? remap.get(link.id) : undefined;
    if (target) {
      internalLinks.set(id, target);
      return { ...node.props, link: { kind: "node", id: target } };
    }
    if (sameBoard && destinationIds.has(link.id)) return node.props;
    const props = { ...node.props };
    delete props["link"];
    return props;
  };
  for (const n of ordered) {
    const lastIndex = lastDescendant.get(n.id);
    const last = lastIndex === undefined ? undefined : ordered[lastIndex];
    if (!n.locked || !last) continue;
    const id = remap.get(n.id) ?? "";
    copySeals.add(id);
    sealAfter.set(last.id, [id, ...(sealAfter.get(last.id) ?? [])]);
  }
  for (const n of ordered) {
    const internal = n.parentId !== null && chosen.has(n.parentId);
    const parentId = internal
      ? (remap.get(n.parentId) ?? null)
      : template
        ? currentGroup
        : n.parentId;
    if (parentId !== null && !internal)
      requireUnlocked(destination, nodesFor(destination, [parentId]), context);
    const order = internal
      ? n.order
      : key(tails.get(parentId) ?? siblings(destination, parentId).at(-1)?.order ?? null);
    tails.set(parentId, order);
    const id = remap.get(n.id) ?? "";
    const { locked: sourceLock, ...data } = n;
    const next = {
      ...data,
      props: copiedProps(n, id),
      ...(sourceLock === undefined || copySeals.has(id) ? {} : { locked: sourceLock }),
      id,
      parentId,
      order,
      pose: internal
        ? n.pose
        : convertPose(
            translatedWorld(world(source, n.id), delta),
            world(destination, parentId),
            n.pose,
          ),
    };
    // Keep a copied locked container and all its descendants together until it is sealed.
    const parentBlock = n.parentId === null ? undefined : blockFor.get(n.parentId);
    const block = parentBlock ?? [];
    if (!parentBlock) blocks.push(block);
    if (parentBlock || copySeals.has(id)) blockFor.set(n.id, block);
    block.push({ op: "node.add", node: next });
    for (const seal of sealAfter.get(n.id) ?? [])
      block.push({ op: "node.lock", id: seal, locked: true });
  }
  let ops = blocks.flat();
  if (internalLinks.size && ops.length > LIMITS.opsPerTransaction) {
    // Mutual links and links to descendants can still point forward. Set them after insertion
    // when the copy is writable; links on locked copies must travel with the target in one batch.
    const protectedIds = new Set(
      ordered.filter((n) => locked(source, n)).map((n) => remap.get(n.id)),
    );
    // A locked link cannot be assigned later. Emit its target block (and parents) first.
    // The assigned order keys and the returned selection retain the original stacking order.
    const readyIds = new Set(destinationIds);
    const pending = blocks.map((block) => {
      const added = block.flatMap((op) => (op.op === "node.add" ? [op.node] : []));
      const ownIds = new Set(added.map((n) => n.id));
      const dependencies = new Set<string>();
      for (const n of added) {
        if (n.parentId && !ownIds.has(n.parentId)) dependencies.add(n.parentId);
        const target = protectedIds.has(n.id) ? internalLinks.get(n.id) : undefined;
        if (target && !ownIds.has(target)) dependencies.add(target);
      }
      return { block, ownIds, dependencies };
    });
    ops = [];
    while (pending.length) {
      const ready = pending.findIndex(({ dependencies }) =>
        [...dependencies].every((id) => readyIds.has(id)),
      );
      // Mutually linked locked copies travel together under the safe-cut check in chunks().
      const [entry] = pending.splice(ready < 0 ? 0 : ready, 1);
      if (!entry) break;
      ops.push(...entry.block);
      for (const id of entry.ownIds) readyIds.add(id);
    }
    const available = new Set(destinationIds);
    const deferred: Op[] = [];
    for (const [i, op] of ops.entries()) {
      if (op.op !== "node.add") continue;
      available.add(op.node.id);
      const target = internalLinks.get(op.node.id);
      if (!target || available.has(target) || protectedIds.has(op.node.id)) continue;
      const props = { ...op.node.props };
      delete props["link"];
      ops[i] = { op: "node.add", node: { ...op.node, props } };
      deferred.push({
        op: "field.set",
        target: "node",
        id: op.node.id,
        path: ["link"],
        value: { kind: "node", id: target },
      });
    }
    ops.push(...deferred);
  }
  const moveEndpoint = (ep: Endpoint): Endpoint => {
    if (ep.kind === "bound" && chosen.has(ep.target))
      return {
        ...ep,
        target: remap.get(ep.target) ?? "",
        fallback: { x: ep.fallback.x + delta.x, y: ep.fallback.y + delta.y },
      };
    const p = ep.kind === "bound" ? ep.fallback : ep;
    return { kind: "point", x: p.x + delta.x, y: p.y + delta.y };
  };
  let edgeOrder = [...destination.edges].sort(compareOrder).at(-1)?.order ?? null;
  for (const e of edges) {
    edgeOrder = key(edgeOrder);
    ops.push({
      op: "edge.put",
      ...e,
      id: remap.get(e.id) ?? "",
      a: moveEndpoint(e.a),
      b: moveEndpoint(e.b),
      order: edgeOrder,
    });
  }
  const affected = [...remap.values()];
  return {
    ops,
    affected,
    skipped: [],
    selection: affected,
    copySeals,
    ...(placement.camera ? { camera: placement.camera } : {}),
  };
}
function isRecord(value: JsonValue | undefined): value is Readonly<Record<string, JsonValue>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isFiniteNumber(value: JsonValue | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function boundsInput(value: JsonValue | undefined): Bounds | undefined {
  if (!isRecord(value)) return undefined;
  const { minX, minY, maxX, maxY } = value;
  if (
    !isFiniteNumber(minX) ||
    !isFiniteNumber(minY) ||
    !isFiniteNumber(maxX) ||
    !isFiniteNumber(maxY) ||
    maxX <= minX ||
    maxY <= minY
  )
    return undefined;
  return { minX, minY, maxX, maxY };
}
function sectionPlacement(
  context: CommandContext,
  scene: Scene,
  parentId: string | null,
  pose: Pose,
): Pose {
  if (parentId !== null) return pose;
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const worldCache = new Map<string, Transform>();
  const fallbackWorld = poseToTransform({ x: 0, y: 0, w: 0, h: 0, r: 0 });
  const worldOf = (id: string): Transform => {
    const cached = worldCache.get(id);
    if (cached) return cached;
    const node = byId.get(id);
    if (!node) return fallbackWorld;
    const local = poseToTransform(node.pose);
    const result =
      node.parentId === null ? local : composeTransforms(worldOf(node.parentId), local);
    worldCache.set(id, result);
    return result;
  };
  const avoid = scene.edges.flatMap((edge) => {
    const [a, b] = resolveConnectorEndpoints(edge, (id) => {
      const node = byId.get(id);
      const shape = node && context.shape(node.type);
      return node && shape?.v === node.v ? { node, world: worldOf(node.id), shape } : undefined;
    });
    const path = connectorPath(
      endpointPosition(a),
      endpointPosition(b),
      edge.props["route"] === "elbow",
    );
    return path.slice(1).map((end, index) => ({ a: path[index] ?? end, b: end }));
  });
  const startPose = context.view.grid?.snap
    ? snapPlacement(context, scene, "core.section", parentId, pose)
    : pose;
  return freeInsertPose(scene, {
    parentId,
    ...(context.view.grid?.snap ? { step: gridStep } : {}),
    centre: { x: startPose.x + startPose.w / 2, y: startPose.y + startPose.h / 2 },
    size: { w: startPose.w, h: startPose.h },
    occupied: scene.nodes
      .filter((node) => node.parentId === parentId)
      .map((node) => box(context, scene, node)),
    avoid,
    gap: gridStep,
  });
}
function build(context: CommandContext, id: CommandId, value: JsonValue): Plan {
  const input = record(value),
    scene = context.session.snapshot().scene;
  const plan: Plan = { ops: [], affected: [], skipped: [] };
  const parentId = context.view.groupPath.at(-1) ?? null;
  switch (id) {
    case "core.node.quickAdd": {
      const source = scene.nodes.find((n) => n.id === input["id"]);
      const direction = adjacentDirections.find((d) => d === input["direction"]);
      if (
        !source ||
        !direction ||
        !quickAddName(source.type) ||
        context.shape(source.type)?.v !== source.v
      )
        throw new CommandError("Choose a sticky or shape");
      requireUnlocked(scene, [source], context);
      let spot = adjacentPlacement(scene.nodes, source, direction);
      if (
        input["preferBelow"] === true &&
        source.type === "core.sticky" &&
        direction === "right" &&
        !spot.immediate
      ) {
        const below = adjacentPlacement(scene.nodes, source, "below");
        if (below.immediate) spot = below;
      }
      const node = makeNode(
        context,
        source.type,
        { pose: { ...spot.pose }, props: { ...source.props } },
        source.parentId,
        lastKey(scene, source.parentId),
      );
      plan.ops.push({ op: "node.add", node });
      plan.selection = [node.id];
      break;
    }
    case "core.node.create": {
      if (parentId !== null) requireUnlocked(scene, nodesFor(scene, [parentId]), context);
      const node = makeNode(
        context,
        string(input["type"]),
        input,
        parentId,
        lastKey(scene, parentId),
      );
      let target = parentId;
      let local = node.pose;
      let bounded = false;
      const placement = input["placement"];
      if (placement === "point" || placement === "free") {
        const centre = { x: local.x + local.w / 2, y: local.y + local.h / 2 };
        if (node.type !== "core.section" && parentId === null) {
          target = insertionParent(context, scene, centre);
          if (target !== null)
            local = convertPose(poseToTransform(local), world(scene, target), local);
        }
        if (placement === "free") {
          const section = scene.nodes.find((n) => n.id === target && n.type === "core.section");
          if (section) {
            local = sectionInsertPose(
              snapPlacement(context, scene, node.type, target, local),
              section.pose,
              siblings(scene, target).map((n) => poseBounds(n.pose)),
            );
            bounded = true;
          } else {
            const spot = freeInsertPose(scene, {
              parentId: target,
              centre: { x: local.x + local.w / 2, y: local.y + local.h / 2 },
              size: local,
            });
            local = { ...local, x: spot.x, y: spot.y };
          }
        }
      }
      const pose =
        node.type === "core.section" && input["exact"] !== true
          ? sectionPlacement(context, scene, parentId, local)
          : local;
      plan.ops.push({
        op: "node.add",
        node: {
          ...node,
          parentId: target,
          order: target === parentId ? node.order : lastKey(scene, target),
          pose: bounded ? pose : snapPlacement(context, scene, node.type, target, pose),
        },
      });
      plan.selection = [node.id];
      break;
    }
    case "core.paste.stickies": {
      const raw = input["lines"];
      if (
        typeof raw !== "string" &&
        !(Array.isArray(raw) && raw.every((v) => typeof v === "string"))
      )
        throw new CommandError("lines must be text or an array of lines");
      const lines = (typeof raw === "string" ? raw.split(/\r?\n/) : raw).filter(
        (s) => s.trim().length > 0,
      );
      if (!lines.length) throw new CommandError("No non-empty lines", "RULE_VIOLATION");
      const at = input["at"] === undefined ? undefined : point(input["at"]);
      const target = at ? insertionParent(context, scene, at) : parentId;
      if (target !== null) requireUnlocked(scene, nodesFor(scene, [target]), context);
      let order = siblings(scene, target).at(-1)?.order ?? null;
      const shape = context.shape("core.sticky");
      if (!shape) throw new CommandError("Missing sticky shape", "NOT_FOUND");
      const size = shape.defaults().pose;
      const visible = boundsInput(input["visible"]);
      const section = at && scene.nodes.find((n) => n.id === target && n.type === "core.section");
      const occupied = section ? siblings(scene, target).map((n) => poseBounds(n.pose)) : [];
      const position = section
        ? { x: at.x - size.w / 2, y: at.y - size.h / 2 }
        : at
          ? freeInsertPose(scene, {
              centre: at,
              size,
              parentId: target,
              occupied: scene.nodes
                .filter((n) => n.parentId === target)
                .map((n) => box(context, scene, n)),
              ...(visible ? { visible } : {}),
            })
          : input["position"] === undefined
            ? { x: 0, y: 0 }
            : point(input["position"]);
      const parentWorld = world(scene, target);
      const pasteLocal = (pose: Pose) =>
        convertPose(
          poseToTransform(context.view.grid?.snap ? { ...pose, ...snapGridPoint(pose) } : pose),
          parentWorld,
          pose,
        );
      const fallback = pasteLocal({ ...size, ...position });
      for (const [i, line] of lines.entries()) {
        order = key(order);
        const n = makeNode(context, "core.sticky", { texts: { body: line } }, target, order);
        const p = {
          ...n.pose,
          x: position.x + (i % 5) * (size.w + 24),
          y: position.y + Math.floor(i / 5) * (size.h + 24),
        };
        let local = pasteLocal(p);
        if (section) {
          local = sectionInsertPose(local, section.pose, occupied, fallback);
          occupied.push(poseBounds(local));
        }
        plan.ops.push({ op: "node.add", node: { ...n, pose: local } });
      }
      plan.selection = plan.ops.flatMap((op) => (op.op === "node.add" ? [op.node.id] : []));
      break;
    }
    case "core.node.move": {
      const delta = point(input["delta"]),
        nodes = selected(scene, input);
      plan.skipped = nodes
        .filter((n) => locked(scene, n))
        .map((n) => n.id)
        .sort();
      const movable = nodes.filter((n) => !locked(scene, n));
      if (!movable.length)
        throw new CommandError(
          `All objects are locked: ${plan.skipped.join(", ")}`,
          "RULE_VIOLATION",
        );
      const moving = roots(scene, movable);
      if (input["nudge"] === true) {
        plan.ops = movedPoses(context, moving, delta, false, true).nodes.map((n) => placed(n));
        break;
      }
      plan.ops = moving.flatMap((n) => {
        const target = snapPlacement(
          context,
          scene,
          n.type,
          n.parentId,
          translated(scene, n, delta),
        );
        if (context.view.grid?.snap && n.pose.x === target.x && n.pose.y === target.y) return [];
        return [placed(n, target)];
      });
      break;
    }
    case "core.node.stepSize": {
      const direction = input["direction"];
      if (direction !== "grow" && direction !== "shrink")
        throw new CommandError("Choose a size direction");
      const factor = direction === "grow" ? 1.1 : 0.9;
      for (const node of selected(scene, input)) {
        if (locked(scene, node)) {
          plan.skipped.push(node.id);
          continue;
        }
        const start = node.pose;
        const step = (value: number) => Math.max(Math.min(value, MIN_RESIZE_SIZE), value * factor);
        const w = step(start.w),
          h = step(start.h);
        if (w === start.w && h === start.h) continue;
        plan.ops.push(
          placed(node, {
            ...start,
            w,
            h,
            x: start.x + (start.w - w) / 2,
            y: start.y + (start.h - h) / 2,
          }),
        );
        const points = node.props["points"];
        if (
          node.type === "core.freehand" &&
          Array.isArray(points) &&
          points.every((v) => typeof v === "number")
        ) {
          plan.ops.push({
            op: "field.set",
            target: "node",
            id: node.id,
            path: ["points"],
            value: points.map((v, i) => v * (i % 2 === 0 ? w / start.w : h / start.h)),
          });
        }
      }
      if (!plan.ops.length)
        throw new CommandError("No selected object can be resized", "RULE_VIOLATION");
      if (plan.ops.length > LIMITS.opsPerTransaction)
        throw new CommandError("Choose fewer objects to resize", "TOO_LARGE");
      break;
    }
    case "core.node.setPose": {
      // [draft] Full pose in the current parent's coordinates.
      const target = pose(input["pose"]);
      const [node] = nodesFor(scene, [string(input["id"])]);
      if (!node) throw new CommandError("Missing node", "NOT_FOUND");
      requireUnlocked(scene, [node], context);
      if (node.type === "core.section" && target.r !== node.pose.r)
        throw new CommandError("Sections cannot rotate", "VALIDATION");
      const moved = target.x !== node.pose.x || target.y !== node.pose.y;
      plan.ops = [
        placed(
          node,
          moved ? snapPlacement(context, scene, node.type, node.parentId, target) : target,
        ),
      ];
      break;
    }
    case "core.node.delete": {
      const ids = strings(input["ids"]);
      if (!ids.length) throw new CommandError("Choose at least one object", "RULE_VIOLATION");
      const edges = new Set(scene.edges.map(({ id }) => id));
      const edgeIds = [...new Set(ids.filter((id) => edges.has(id)))];
      const nodes = nodesFor(
        scene,
        ids.filter((id) => !edges.has(id)),
      );
      const nodeOps = removalOps(
        scene,
        nodes.map(({ id }) => id),
      );
      const removed = nodeOps.flatMap((op) => (op.op === "node.remove" ? [op.id] : []));
      requireUnlocked(scene, nodesFor(scene, removed), context);
      plan.ops = [...edgeIds.map((id): Op => ({ op: "edge.remove", id })), ...nodeOps];
      const deleted = new Set([...edgeIds, ...removed]);
      plan.selection = context.view.selection.filter((id) => !deleted.has(id));
      break;
    }
    case "core.node.duplicate": {
      const ids = strings(input["ids"]);
      if (!ids.length) throw new CommandError("Choose objects to duplicate", "RULE_VIOLATION");
      for (const id of ids)
        if (!scene.nodes.some((n) => n.id === id) && !scene.edges.some((e) => e.id === id))
          throw new CommandError(`Missing object ${id}`, "NOT_FOUND");
      return copyPlan(
        context,
        scene,
        ids.filter((id) => scene.nodes.some((n) => n.id === id)),
        ids.filter((id) => scene.edges.some((e) => e.id === id)),
        null,
        scene,
        false,
        true,
      );
    }
    case "core.template.insert": {
      const payload = record(input["fragment"] ?? input["template"] ?? value);
      const fragment = parseFragment(payload, scene);
      const at = input["at"] === undefined ? undefined : point(input["at"]);
      const anchor =
        input["placeNearOriginal"] === true || (at !== undefined && input["position"] === undefined)
          ? null
          : point(input["position"]);
      const position = anchor && (context.view.grid?.snap ? snapGridPoint(anchor) : anchor);
      const visible = boundsInput(input["visible"]);
      if (!fragment.nodes.length && !fragment.edges.length)
        throw new CommandError("Empty template", "RULE_VIOLATION");
      const bounds = unionBounds(fragment.nodes.map((n) => box(context, fragment, n)));
      const endpoints = fragment.edges
        .flatMap((e) => [e.a, e.b])
        .map((e) => (e.kind === "bound" ? e.fallback : e));
      const minX = bounds?.minX ?? Math.min(...endpoints.map((p) => p.x)),
        minY = bounds?.minY ?? Math.min(...endpoints.map((p) => p.y));
      return copyPlan(
        context,
        fragment,
        fragment.nodes.map((n) => n.id),
        fragment.edges.map((e) => e.id),
        position && { x: position.x - minX, y: position.y - minY },
        scene,
        true,
        payload["sourceBoardId"] === context.session.boardId,
        at || visible ? { ...(at ? { at } : {}), ...(visible ? { visible } : {}) } : undefined,
      );
    }
    case "core.node.reparent": {
      const n = nodesFor(scene, [string(input["id"])])[0];
      if (!n) throw new CommandError("Missing node");
      const parent = input["parent"] === null ? null : string(input["parent"]);
      requireUnlocked(scene, [n, ...(parent === null ? [] : nodesFor(scene, [parent]))], context);
      let ancestor = parent;
      while (ancestor !== null) {
        if (ancestor === n.id) throw new CommandError("Parent cycle", "RULE_VIOLATION");
        ancestor = nodesFor(scene, [ancestor])[0]?.parentId ?? null;
      }
      const neighbors = record(
        input["neighbours"] ?? input["between"] ?? { after: null, before: null },
      );
      const after = neighbors["after"] === null ? null : string(neighbors["after"]),
        before = neighbors["before"] === null ? null : string(neighbors["before"]);
      const neighbor = (id: string | null) => {
        if (id === null) return null;
        const value = nodesFor(scene, [id])[0];
        if (value?.parentId !== parent || value.id === n.id)
          throw new CommandError("Invalid order neighbour");
        return value.order;
      };
      const order = key(neighbor(after), neighbor(before));
      const target = convertPose(world(scene, n.id), world(scene, parent), n.pose);
      plan.ops = [
        {
          op: "node.place",
          id: n.id,
          parentId: parent,
          order,
          pose:
            parent !== n.parentId ? snapPlacement(context, scene, n.type, parent, target) : target,
          between: { after, before },
        },
      ];
      break;
    }
    case "core.group.create": {
      const nodes = selected(scene, input);
      if (nodes.length < 2 || nodes.some((n) => n.parentId !== nodes[0]?.parentId))
        throw new CommandError("Grouping requires at least two siblings", "RULE_VIOLATION");
      requireUnlocked(scene, nodes, context);
      const bounds = unionBounds(nodes.map((n) => box(context, scene, n)));
      if (!bounds) throw new CommandError("No bounds");
      const worldPose = {
        x: bounds.minX,
        y: bounds.minY,
        w: bounds.maxX - bounds.minX,
        h: bounds.maxY - bounds.minY,
        r: 0,
      };
      const parent = nodes[0]?.parentId ?? null;
      const peers = siblings(scene, parent);
      const first = peers.findIndex((n) => n.id === nodes[0]?.id);
      const chosen = new Set(nodes.map((n) => n.id));
      const groupOrder = key(
        peers[first - 1]?.order ?? null,
        peers.slice(first + 1).find((n) => !chosen.has(n.id))?.order ?? null,
      );
      const group = makeNode(context, "core.group", {}, parent, groupOrder);
      const groupPose = convertPose(poseToTransform(worldPose), world(scene, parent), worldPose);
      const groupWorld = localPoseWorld(groupPose, world(scene, parent));
      plan.ops = [
        { op: "node.add", node: { ...group, pose: groupPose } },
        ...nodes.map((n) =>
          placed(n, convertPose(world(scene, n.id), groupWorld, n.pose), group.id),
        ),
      ];
      plan.selection = [group.id];
      break;
    }
    case "core.group.dissolve": {
      const group = nodesFor(scene, [string(input["id"])])[0];
      if (group?.type !== "core.group") throw new CommandError("Choose a group", "RULE_VIOLATION");
      const children = siblings(scene, group.id);
      requireUnlocked(scene, [group, ...children], context);
      const peers = siblings(scene, group.parentId);
      const index = peers.findIndex((n) => n.id === group.id);
      let lo = peers[index - 1]?.order ?? null;
      const hi = peers[index + 1]?.order ?? null;
      for (const child of children) {
        lo = key(lo, hi);
        plan.ops.push(
          placed(
            child,
            convertPose(world(scene, child.id), world(scene, group.parentId), child.pose),
            group.parentId,
            lo,
          ),
        );
      }
      plan.ops.push({ op: "node.remove", id: group.id });
      plan.selection = children.map((n) => n.id);
      break;
    }
    case "core.arrange.tidy": {
      const nodes = selected(scene, input);
      requireUnlocked(scene, nodes, context);
      const line = tidyLine(nodes);
      if (!line) throw new CommandError("Choose objects in a row or column");
      const gap = number(input["gap"]);
      if (gap < 0) throw new CommandError("Spacing must be zero or greater");
      const move =
        input["moveId"] === undefined
          ? undefined
          : { id: string(input["moveId"]), index: number(input["index"]) };
      if (
        move &&
        (!nodes.some((n) => n.id === move.id) ||
          !Number.isInteger(move.index) ||
          move.index < 0 ||
          move.index >= nodes.length)
      )
        throw new CommandError("Invalid tidy position");
      const poses = tidyPoses(line, gap, move);
      for (const node of nodes) {
        const pose = poses.get(node.id);
        if (pose && (pose.x !== node.pose.x || pose.y !== node.pose.y))
          plan.ops.push(placed(node, pose));
      }
      break;
    }
    case "core.arrange.align":
    case "core.arrange.distribute": {
      const mode = string(input["mode"]);
      const modes =
        id === "core.arrange.align"
          ? ["left", "center", "right", "top", "middle", "bottom"]
          : ["horizontal", "vertical"];
      if (!modes.includes(mode)) throw new CommandError("Invalid arrangement mode");
      const nodes = selected(scene, input);
      requireUnlocked(scene, nodes, context);
      if (nodes.length < (id === "core.arrange.align" ? 2 : 3))
        throw new CommandError("Choose more objects", "RULE_VIOLATION");
      if (roots(scene, nodes).length !== nodes.length)
        throw new CommandError("Arrange ancestors and children separately", "RULE_VIOLATION");
      const entries = nodes.map((n) => ({ n, b: box(context, scene, n) }));
      const bounds = unionBounds(entries.map((e) => e.b));
      if (!bounds) throw new CommandError("No bounds");
      if (id === "core.arrange.align")
        for (const { n, b } of entries) {
          const dx =
            mode === "left"
              ? bounds.minX - b.minX
              : mode === "right"
                ? bounds.maxX - b.maxX
                : mode === "center"
                  ? (bounds.minX + bounds.maxX - b.minX - b.maxX) / 2
                  : 0;
          const dy =
            mode === "top"
              ? bounds.minY - b.minY
              : mode === "bottom"
                ? bounds.maxY - b.maxY
                : mode === "middle"
                  ? (bounds.minY + bounds.maxY - b.minY - b.maxY) / 2
                  : 0;
          plan.ops.push(placed(n, translated(scene, n, { x: dx, y: dy })));
        }
      else {
        const horizontal = mode === "horizontal";
        const start = (b: typeof bounds) => (horizontal ? b.minX : b.minY);
        const end = (b: typeof bounds) => (horizontal ? b.maxX : b.maxY);
        entries.sort((a, b) => start(a.b) - start(b.b) || compareOrder(a.n, b.n));
        const gap =
          (end(bounds) - start(bounds) - entries.reduce((s, e) => s + end(e.b) - start(e.b), 0)) /
          (entries.length - 1);
        let next = start(bounds);
        for (const { n, b } of entries) {
          const d = next - start(b);
          plan.ops.push(
            placed(n, translated(scene, n, horizontal ? { x: d, y: 0 } : { x: 0, y: d })),
          );
          next += end(b) - start(b) + gap;
        }
      }
      break;
    }
    case "core.arrange.order": {
      const direction = string(input["direction"]);
      if (!["front", "back", "forward", "backward"].includes(direction))
        throw new CommandError("Invalid order direction");
      const nodes = selected(scene, input);
      requireUnlocked(scene, nodes, context);
      const ids = new Set(nodes.map((n) => n.id));
      for (const parent of new Set(nodes.map((n) => n.parentId))) {
        const peers = siblings(scene, parent);
        let desired = [...peers];
        if (direction === "front")
          desired = [...peers.filter((n) => !ids.has(n.id)), ...peers.filter((n) => ids.has(n.id))];
        if (direction === "back")
          desired = [...peers.filter((n) => ids.has(n.id)), ...peers.filter((n) => !ids.has(n.id))];
        if (direction === "forward")
          for (let i = desired.length - 2; i >= 0; i--) {
            const a = desired[i],
              b = desired[i + 1];
            if (a && b && ids.has(a.id) && !ids.has(b.id)) {
              desired[i] = b;
              desired[i + 1] = a;
            }
          }
        if (direction === "backward")
          for (let i = 1; i < desired.length; i++) {
            const a = desired[i],
              b = desired[i - 1];
            if (a && b && ids.has(a.id) && !ids.has(b.id)) {
              desired[i] = b;
              desired[i - 1] = a;
            }
          }
        let lo: string | null = null;
        for (let i = 0; i < desired.length; i++) {
          const n = desired[i];
          if (!n) continue;
          if (!ids.has(n.id)) {
            lo = n.order;
            continue;
          }
          const hi = desired.slice(i + 1).find((n) => !ids.has(n.id))?.order ?? null;
          lo = key(lo, hi);
          plan.ops.push(placed(n, n.pose, n.parentId, lo));
        }
      }
      break;
    }
    case "core.lock.set": {
      if (typeof input["locked"] !== "boolean") throw new CommandError("locked must be boolean");
      plan.ops = selected(scene, input).map((n) => ({
        op: "node.lock",
        id: n.id,
        locked: input["locked"] as boolean,
      }));
      break;
    }
    case "core.edge.connect": {
      const endpoints = input["endpoints"] === undefined ? input : record(input["endpoints"]);
      const a = endpoint(endpoints["a"]),
        b = endpoint(endpoints["b"]);
      const type = input["type"] === undefined ? "core.connector" : string(input["type"]);
      const props = {
        ...(type === "core.connector" ? { route: "straight", endArrow: "arrow" } : {}),
        ...(input["props"] === undefined ? {} : record(input["props"])),
      };
      const texts = input["texts"] === undefined ? {} : textMap(input["texts"]);
      const id = context.newId();
      plan.ops = [
        {
          op: "edge.put",
          id,
          type,
          v: 1,
          a: context.view.grid?.snap ? snapGridEndpoint(a) : a,
          b: context.view.grid?.snap ? snapGridEndpoint(b) : b,
          order: key([...scene.edges].sort(compareOrder).at(-1)?.order ?? null),
          props,
          texts,
        },
      ];
      if (input["select"] === true) plan.selection = [id];
      break;
    }
    case "core.edge.reattach": {
      const id = string(input["id"]);
      const edge = scene.edges.find((item) => item.id === id);
      if (!edge) throw new CommandError(`Missing edge ${id}`, "NOT_FOUND");
      const a = endpoint(input["a"]);
      const b = endpoint(input["b"]);
      const props = { ...edge.props };
      if (edge.type === "core.connector") {
        if (input["autoStart"] === true) props["autoStart"] = true;
        if (input["autoEnd"] === true) props["autoEnd"] = true;
        if (input["pinStart"] === true || a.kind === "point") delete props["autoStart"];
        if (input["pinEnd"] === true || b.kind === "point") delete props["autoEnd"];
      }
      plan.ops = [
        {
          op: "edge.put",
          id,
          type: edge.type,
          v: edge.v,
          a,
          b,
          order: edge.order,
          props,
          texts: edge.texts,
        },
      ];
      break;
    }
    case "core.edge.delete": {
      const ids = strings(input["ids"]);
      if (!ids.length) throw new CommandError("Choose connections", "RULE_VIOLATION");
      for (const id of ids)
        if (!scene.edges.some((e) => e.id === id))
          throw new CommandError(`Missing edge ${id}`, "NOT_FOUND");
      plan.ops = ids.map((id) => ({ op: "edge.remove", id }));
      plan.selection = context.view.selection.filter((id) => !ids.includes(id));
      break;
    }
    case "core.field.set":
    case "core.field.unset": {
      const target = input["target"];
      if (target !== "node" && target !== "edge")
        throw new CommandError("target must be node or edge");
      const objectId = string(input["id"]);
      const rawPath = input["path"];
      if (!Array.isArray(rawPath)) throw new CommandError("path must be an array");
      const path = rawPath.map(string);
      if (
        path.length === 0 ||
        path.some((p) => ["__proto__", "constructor", "prototype"].includes(p))
      )
        throw new CommandError("Only props paths can be changed");
      if (target === "node") {
        const n = nodesFor(scene, [objectId])[0];
        if (n) {
          requireUnlocked(scene, [n], context);
          if (context.shape(n.type)?.fieldAccess(path) !== "writable")
            throw new CommandError("Property is not writable", "RULE_VIOLATION");
        }
      } else if (!scene.edges.some((e) => e.id === objectId))
        throw new CommandError("Missing edge", "NOT_FOUND");
      if (id === "core.field.set") {
        const value = input["value"];
        if (value === undefined) throw new CommandError("Missing field value");
        plan.ops = [{ op: "field.set", target, id: objectId, path, value }];
      } else plan.ops = [{ op: "field.unset", target, id: objectId, path }];
      break;
    }
  }
  plan.affected = [
    ...new Set(
      plan.ops.flatMap((op) => (op.op === "node.add" ? [op.node.id] : "id" in op ? [op.id] : [])),
    ),
  ];
  return plan;
}

/** Keep groups nonempty and copied containers sealed at each boundary. [arch p24; draft] */
function chunks(scene: Scene, { ops, copySeals }: Plan): Op[][] {
  const result: Op[][] = [];
  let current: Op[] = [],
    costs: number[] = [];
  let lastSafe = 0;
  const parents = new Map(scene.nodes.map((n) => [n.id, n.parentId]));
  const groups = new Set(scene.nodes.filter((n) => n.type === "core.group").map((n) => n.id));
  const endpoints = new Map(scene.edges.map((e) => [e.id, [e.a, e.b]]));
  const unsealed = new Set<string>();
  const pendingLinkTargets = new Set<string>();
  for (const op of ops) {
    // A domain may free an endpoint or remove its edge. Freeing is the conservative bound:
    // a later deletion of the other endpoint can still require another disposition.
    const incident =
      op.op === "node.remove"
        ? [...endpoints.entries()].filter(([, ends]) =>
            ends.some((e) => e.kind === "bound" && e.target === op.id),
          )
        : [];
    const cost = 1 + incident.length;
    if (costs.reduce((a, b) => a + b, 0) + cost > LIMITS.opsPerTransaction) {
      if (!lastSafe)
        throw new CommandError(
          "An indivisible change exceeds the expanded operation limit",
          "TOO_LARGE",
        );
      result.push(current.slice(0, lastSafe));
      current = current.slice(lastSafe);
      costs = costs.slice(lastSafe);
      lastSafe = 0;
      if (costs.reduce((a, b) => a + b, 0) + cost > LIMITS.opsPerTransaction)
        throw new CommandError(
          "An indivisible change exceeds the expanded operation limit",
          "TOO_LARGE",
        );
    }
    current.push(op);
    costs.push(cost);
    if (op.op === "node.add") {
      parents.set(op.node.id, op.node.parentId);
      pendingLinkTargets.delete(op.node.id);
      const link =
        copySeals && isLinkableType(op.node.type)
          ? parseObjectLink(op.node.props["link"])
          : undefined;
      if (link?.kind === "node" && !parents.has(link.id)) pendingLinkTargets.add(link.id);
      if (op.node.type === "core.group") groups.add(op.node.id);
      if (copySeals?.has(op.node.id)) unsealed.add(op.node.id);
    }
    if (op.op === "node.lock") unsealed.delete(op.id);
    if (op.op === "node.place") parents.set(op.id, op.parentId);
    if (op.op === "node.remove") {
      parents.delete(op.id);
      groups.delete(op.id);
      for (const [id, ends] of incident)
        endpoints.set(
          id,
          ends.map((e) =>
            e.kind === "bound" && e.target === op.id ? { kind: "point", ...e.fallback } : e,
          ),
        );
    }
    if (op.op === "edge.put") endpoints.set(op.id, [op.a, op.b]);
    if (op.op === "edge.remove") endpoints.delete(op.id);
    const nonempty = new Set(parents.values());
    if (
      pendingLinkTargets.size === 0 &&
      unsealed.size === 0 &&
      [...groups].every((id) => nonempty.has(id))
    )
      lastSafe = current.length;
  }
  if (lastSafe !== current.length)
    throw new CommandError("Action would leave an empty group", "RULE_VIOLATION");
  if (current.length) result.push(current);
  return result;
}
function previewContext(context: CommandContext): CommandContext {
  let count = 0;
  const scene = context.session.snapshot().scene;
  const used = new Set([...scene.nodes, ...scene.edges].map((n) => n.id));
  return {
    ...context,
    newId: () => {
      let id: string;
      do {
        id = `estimate-${String(++count)}`;
      } while (used.has(id));
      return id;
    },
  };
}
/** Built-in syntax failures precede availability errors, without consuming host ids. [draft] */
export function validateObjectInput(
  id: string,
  context: CommandContext,
  input: JsonValue,
): Result<never> | null {
  if (!isCommand(id)) return null;
  try {
    build(previewContext(context), id, input);
    return null;
  } catch (error) {
    if (error instanceof CommandError && error.code === "VALIDATION") return failed(error);
    if (error instanceof CommandError) return null;
    throw error;
  }
}
/** Registered object commands and estimates. Inputs follow the TASK-11 table; supplemental shapes are draft. */
export function createObjectCommands(): CommandDefinition[] {
  return (Object.keys(DESCRIPTIONS) as CommandId[]).map((id) => ({
    id,
    describe: () => DESCRIPTIONS[id],
    availability(context, input) {
      try {
        writable(context);
        const plan = build(previewContext(context), id, input);
        chunks(context.session.snapshot().scene, plan);
        return { available: true };
      } catch (error) {
        if (error instanceof CommandError) return { available: false, reason: error.message };
        throw error;
      }
    },
    estimate(context, input) {
      const plan = build(previewContext(context), id, input);
      return {
        transactions: chunks(context.session.snapshot().scene, plan).length,
        operations: plan.ops.length,
      };
    },
    run(context, input): Result<CommandOutcome> {
      try {
        writable(context);
        const plan = build(context, id, input);
        const batches = chunks(context.session.snapshot().scene, plan);
        const skipped = plan.skipped.map((id) => ({
          id,
          reason: "Object is locked or has a locked ancestor",
        }));
        const receipts: Receipt[] = [];
        const acceptedIds = new Set<string>();
        const undoGroup = batches.length > 1 ? context.newId() : undefined;
        for (const ops of batches) {
          const previous = receipts.at(-1);
          const result = context.session.submit(ops, {
            description: DESCRIPTIONS[id],
            ...(undoGroup === undefined ? {} : { undoGroup }),
            ...(previous ? { dependsOn: [previous.txnId] } : {}),
          });
          if (!result.ok) {
            if (!receipts.length) return result;
            const receipt = receipts.at(-1);
            return {
              ok: true,
              value: {
                affected: [...acceptedIds],
                skipped,
                batch: receipts,
                ...(receipt ? { receipt } : {}),
                incomplete: result.problem,
              },
            };
          }
          for (const op of ops) {
            if (op.op === "node.add") acceptedIds.add(op.node.id);
            else if ("id" in op) acceptedIds.add(op.id);
          }
          for (const affected of result.value.affected) acceptedIds.add(affected);
          receipts.push(result.value);
        }
        if (plan.selection)
          context.setView({
            selection: plan.selection,
            ...(plan.camera ? { camera: plan.camera } : {}),
          });
        const receipt = receipts.at(-1);
        return {
          ok: true,
          value: {
            affected: [
              ...new Set([...plan.affected, ...receipts.flatMap((receipt) => receipt.affected)]),
            ],
            skipped,
            ...(receipt ? { receipt } : {}),
            ...(receipts.length > 1 ? { batch: receipts } : {}),
          },
        };
      } catch (error) {
        return failed(error);
      }
    },
  }));
}
