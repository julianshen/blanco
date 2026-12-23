import { enterPath, exitGroupPath, exitPath, groupTarget } from "./group-target";
import { coreShapes, coreRules } from "@blanco/rules";
import { createObjectCommands } from "./object-commands";
import { moveToFrameCommand } from "./frame-placement";
import { createAssetInsertCommand } from "./asset-commands";
import {
  GEOMETRY_MAX_MAGNITUDE,
  pointsBounds,
  poseCorners,
  unionBounds,
  worldTransformOf,
  applyTransform,
  type Bounds,
} from "@blanco/geometry";
import {
  canvasMetrics,
  type Id,
  type JsonValue,
  type Pose,
  type Result,
  type SceneNode,
} from "@blanco/model";
import type {
  Availability,
  Camera,
  CommandContext,
  CommandDefinition,
  CommandOutcome,
  Plugin,
  PresentationCursor,
  ViewState,
  ToolDefinition,
} from "./contracts";

import { orderedSections } from "./sections";
import { searchTargetCenter } from "./search";

import { clampZoom, fitCamera } from "./camera-fit";

/** Built-in view command IDs that remain available in read-only sessions. [draft] */
export const VIEW_COMMAND_IDS: ReadonlySet<string> = new Set([
  "core.view.pan",
  "core.view.zoom",
  "core.view.fit",
  "core.view.previous",
  "core.view.set",
  "core.view.frame",
  "core.sections.present",
  "core.select.set",
  "core.select.clear",
  "core.tool.set",
  "core.group.enter",
  "core.group.exit",
]);

function isRecord(value: JsonValue | undefined): value is Readonly<Record<string, JsonValue>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: JsonValue | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** [draft] core.view.fit accepts an optional unobstructed area in viewport CSS pixels. */
function fitArea(
  value: JsonValue | undefined,
): NonNullable<CommandContext["viewport"]> | undefined {
  if (!isRecord(value)) return undefined;
  const { width, height } = value;
  if (!isFiniteNumber(width) || width <= 0 || !isFiniteNumber(height) || height <= 0)
    return undefined;
  return { width, height };
}

function validationError(message: string): Result<CommandOutcome> {
  return {
    ok: false,
    problem: { code: "VALIDATION", message, requestId: "editor", retryable: false },
  };
}

/** Validate built-in payloads before contextual availability checks. */
export function validateCoreInput(
  id: string,
  input: JsonValue,
  viewport: CommandContext["viewport"],
): Result<never> | null {
  if (!VIEW_COMMAND_IDS.has(id)) return null;
  const invalid = (): Result<never> => ({
    ok: false,
    problem: {
      code: "VALIDATION",
      message: `Invalid input for ${id}`,
      requestId: "editor",
      retryable: false,
    },
  });
  if (!isRecord(input)) return invalid();
  switch (id) {
    case "core.view.pan":
      if (!isFiniteNumber(input["dx"]) || !isFiniteNumber(input["dy"])) return invalid();
      break;
    case "core.view.zoom":
      if (
        !isFiniteNumber(input["factor"]) ||
        input["factor"] <= 0 ||
        (input["at"] !== undefined &&
          (!isRecord(input["at"]) ||
            !isFiniteNumber(input["at"]["x"]) ||
            !isFiniteNumber(input["at"]["y"])))
      )
        return invalid();
      break;
    case "core.view.fit":
      if (input["area"] !== undefined && !fitArea(input["area"])) return invalid();
      if (input["target"] !== "board" && input["target"] !== "selection") return invalid();
      if (
        viewport !== null &&
        (!Number.isFinite(viewport.width) ||
          !Number.isFinite(viewport.height) ||
          viewport.width <= 0 ||
          viewport.height <= 0)
      )
        return invalid();
      break;
    case "core.view.set":
      if (!readView(input)) return invalid();
      break;
    case "core.sections.present":
      if (!presentationAction(input["action"])) return invalid();
      break;
    case "core.select.set":
      if (!Array.isArray(input["ids"]) || !input["ids"].every((id) => typeof id === "string"))
        return invalid();
      break;
    case "core.tool.set":
      if (typeof input["tool"] !== "string" || input["tool"].length === 0) return invalid();
      break;
    case "core.view.frame":
    case "core.group.enter":
      if (typeof input["id"] !== "string" || input["id"].length === 0) return invalid();
      break;
  }
  return null;
}
function validCamera(camera: Camera): boolean {
  return (
    Number.isFinite(camera.zoom) &&
    camera.zoom >= canvasMetrics.zoomMin &&
    camera.zoom <= canvasMetrics.zoomMax &&
    Number.isFinite(camera.offsetX) &&
    Math.abs(camera.offsetX) <= GEOMETRY_MAX_MAGNITUDE &&
    Number.isFinite(camera.offsetY) &&
    Math.abs(camera.offsetY) <= GEOMETRY_MAX_MAGNITUDE
  );
}

function readView(
  input: JsonValue,
): { readonly camera: Camera; readonly selection: readonly Id[] } | null {
  if (!isRecord(input)) return null;
  const { camera, selection } = input;
  if (
    !isRecord(camera) ||
    !Array.isArray(selection) ||
    !selection.every((id): id is Id => typeof id === "string")
  )
    return null;
  const { zoom, offsetX, offsetY } = camera;
  if (!isFiniteNumber(zoom) || !isFiniteNumber(offsetX) || !isFiniteNumber(offsetY)) return null;
  const next = { zoom, offsetX, offsetY };
  return validCamera(next) ? { camera: next, selection } : null;
}

function liveSelection(context: CommandContext, ids: readonly Id[]): readonly Id[] {
  const scene = context.session.snapshot().scene;
  const known = new Set([...scene.nodes, ...scene.edges].map((object) => object.id));
  return [...new Set(ids.filter((id) => known.has(id)))];
}

function nodeWorldBounds(
  context: CommandContext,
  node: SceneNode,
  byId: ReadonlyMap<string, SceneNode>,
): Bounds | null {
  const chain: Pose[] = [];
  const seen = new Set<string>();
  let current: SceneNode | undefined = node;
  while (current !== undefined) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    chain.unshift(current.pose);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  const world = worldTransformOf(chain);
  const shape = context.shape(node.type);
  const localPose: Pose =
    shape?.v === node.v
      ? shape.geometry.bounds(node)
      : { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
  const corners = poseCorners(localPose).map((c) => applyTransform(world, c));
  return pointsBounds(corners);
}

function computeFitTargetBounds(
  context: CommandContext,
  target: "board" | "selection",
): Bounds | null {
  const { nodes } = context.session.snapshot().scene;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const candidates =
    target === "board" ? nodes : nodes.filter((n) => context.view.selection.includes(n.id));
  const boxes: Bounds[] = [];
  for (const node of candidates) {
    const box = nodeWorldBounds(context, node, byId);
    if (box !== null) boxes.push(box);
  }
  return unionBounds(boxes);
}

function frameCamera(
  context: CommandContext,
  id: Id,
  maxZoom: number = canvasMetrics.zoomMax,
): Camera | null {
  const { viewport } = context;
  if (!viewport || viewport.width <= 0 || viewport.height <= 0) return null;
  const scene = context.session.snapshot().scene;
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const node = byId.get(id);
  const bounds = node && nodeWorldBounds(context, node, byId);
  if (bounds) return fitCamera(bounds, viewport, maxZoom);
  const center = searchTargetCenter(scene, id, (type) => context.shape(type));
  if (!center) return null;
  const { zoom } = context.view.camera;
  return {
    zoom,
    offsetX: viewport.width / 2 - center.x * zoom,
    offsetY: viewport.height / 2 - center.y * zoom,
  };
}

function presentationAction(
  value: JsonValue | undefined,
): value is "start" | "next" | "previous" | "exit" {
  return value === "start" || value === "next" || value === "previous" || value === "exit";
}

export function presentationView(
  context: CommandContext,
  cursor: PresentationCursor | null,
): Partial<ViewState> {
  if (cursor === null) {
    const saved = context.view.presentation?.previous;
    return saved
      ? {
          presentation: null,
          camera: saved.camera,
          selection: liveSelection(context, saved.selection),
        }
      : { presentation: null };
  }
  const camera = frameCamera(context, cursor.id);
  return {
    presentation: cursor,
    ...(camera && validCamera(camera) ? { camera } : {}),
  };
}

/** Hooks for tracking camera history and switching tools inside core commands. [draft] */
export interface CoreCommandHost {
  notifyViewport(): void;
  hasPreviousCamera(): boolean;
  pushPreviousCamera(camera: Camera): void;
  popPreviousCamera(): Camera | null;
  hasTool(toolId: string): boolean;
  cancelActiveTool(): void;
}

/** Default built-in `core.select` tool. [draft] */
export const coreSelectTool: ToolDefinition = {
  id: "core.select",
  onPointerDown(context, pointer) {
    const scene = context.session.snapshot().scene;
    const known = new Set([...scene.nodes, ...scene.edges].map((object) => object.id));
    const hit = pointer.targets.find((id) => known.has(id));
    const groupPath = exitPath(scene.nodes, scene.edges, hit, context.view.groupPath);
    const target = hit && groupTarget(scene.nodes, hit, groupPath);
    const selection = context.view.selection;
    context.setView({
      groupPath,
      selection:
        target === undefined
          ? pointer.modifiers.shift
            ? selection
            : []
          : pointer.modifiers.shift
            ? selection.includes(target)
              ? selection.filter((id) => id !== target)
              : [...selection, target]
            : [target],
    });
  },
  onPointerMove: () => undefined,
  onPointerUp: () => undefined,
  cancel: () => undefined,
};

/** [draft] Uses the TASK-20 fallback copy until the session supplies target descriptions. */
function createHistoryCommand(action: "undo" | "redo"): CommandDefinition {
  const target = (session: CommandContext["session"]) => {
    const history = session.history;
    if (!session.capabilities.includes("history") || history === undefined) {
      return { ok: false, reason: "This board does not keep history" } as const;
    }
    const txnId = action === "undo" ? history.undoTarget() : history.redoTarget();
    return txnId === null
      ? ({ ok: false, reason: `Nothing to ${action}` } as const)
      : ({ ok: true, txnId } as const);
  };

  return {
    id: `core.history.${action}`,
    describe: () => (action === "undo" ? "Undo" : "Redo"),
    availability({ session }) {
      const current = target(session);
      return current.ok ? { available: true } : { available: false, reason: current.reason };
    },
    run({ session }) {
      const current = target(session);
      if (!current.ok) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: current.reason,
            requestId: "editor",
            retryable: false,
          },
        };
      }
      const submitted = session.submit([{ op: `history.${action}`, txnId: current.txnId }], {
        description: "Undo",
      });
      return submitted.ok
        ? { ok: true, value: { affected: submitted.value.affected, receipt: submitted.value } }
        : submitted;
    },
  };
}

/** Creates the built-in `core` plugin registering `core.select` and the built-in commands. [draft] */
export function createCorePlugin(host: CoreCommandHost): Plugin {
  // A pointer can enter a group through several implicit sections in one step.
  // Retain the starting depth of each active entry so exit reverses that step.
  const entryDepth = new Map<Id, number>();
  const commands: CommandDefinition[] = [
    {
      id: "core.view.pan",
      describe: () => "Pan view",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input) || !isFiniteNumber(input["dx"]) || !isFiniteNumber(input["dy"])) {
          return validationError("core.view.pan requires finite dx and dy");
        }
        const camera = {
          zoom: context.view.camera.zoom,
          offsetX: context.view.camera.offsetX + input["dx"],
          offsetY: context.view.camera.offsetY + input["dy"],
        };
        if (!validCamera(camera)) return validationError("Pan exceeds the camera domain");
        host.pushPreviousCamera(context.view.camera);
        context.setView({ camera });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.view.zoom",
      describe: () => "Zoom view",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input) || !isFiniteNumber(input["factor"]) || input["factor"] <= 0)
          return validationError("core.view.zoom requires a positive factor");
        const at = input["at"];
        let atX = (context.viewport?.width ?? 0) / 2;
        let atY = (context.viewport?.height ?? 0) / 2;
        if (at !== undefined) {
          if (!isRecord(at) || !isFiniteNumber(at["x"]) || !isFiniteNumber(at["y"]))
            return validationError("core.view.zoom requires a finite anchor");
          atX = at["x"];
          atY = at["y"];
        }
        const factor = input["factor"];
        const prev = context.view.camera;
        const nextZoom = clampZoom(prev.zoom * factor);
        const worldX = (atX - prev.offsetX) / prev.zoom;
        const worldY = (atY - prev.offsetY) / prev.zoom;
        const camera = {
          zoom: nextZoom,
          offsetX: atX - worldX * nextZoom,
          offsetY: atY - worldY * nextZoom,
        };
        if (!validCamera(camera)) return validationError("Zoom exceeds the camera domain");
        host.pushPreviousCamera(prev);
        context.setView({ camera });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.view.fit",
      describe: (input) =>
        isRecord(input) && input["target"] === "selection" ? "Fit selection" : "Fit board",
      availability(context, input): Availability {
        if (!isRecord(input) || (input["target"] !== "board" && input["target"] !== "selection")) {
          return { available: false, reason: "Invalid fit target" };
        }
        if (
          context.viewport === null ||
          context.viewport.width <= 0 ||
          context.viewport.height <= 0
        ) {
          return { available: false, reason: "Viewport size is unavailable" };
        }
        if (input["target"] === "selection" && context.view.selection.length === 0) {
          return { available: false, reason: "Nothing selected to fit" };
        }
        if (computeFitTargetBounds(context, input["target"]) === null) {
          return { available: false, reason: "Nothing to fit" };
        }
        return { available: true };
      },
      run(context, input) {
        if (!isRecord(input) || (input["target"] !== "board" && input["target"] !== "selection")) {
          return validationError("core.view.fit requires target 'board' or 'selection'");
        }
        const area = fitArea(input["area"]);
        const viewport = area ?? context.viewport;
        if (viewport === null || viewport.width <= 0 || viewport.height <= 0) {
          return validationError("Viewport size is unavailable");
        }
        const bounds = computeFitTargetBounds(context, input["target"]);
        if (bounds === null) {
          return validationError("Nothing to fit");
        }
        const camera = fitCamera(bounds, viewport);
        if (!validCamera(camera)) return validationError("Fit exceeds the camera domain");
        host.pushPreviousCamera(context.view.camera);
        context.setView({ camera });
        if (
          area &&
          (area.width !== context.viewport?.width || area.height !== context.viewport.height)
        )
          host.notifyViewport();
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.view.previous",
      describe: () => "Previous view",
      availability: (): Availability =>
        host.hasPreviousCamera()
          ? { available: true }
          : { available: false, reason: "No previous view" },
      run(context, input) {
        if (!isRecord(input)) {
          return validationError("core.view.previous requires an object input");
        }
        const previous = host.popPreviousCamera();
        if (previous === null) {
          return {
            ok: false,
            problem: {
              code: "RULE_VIOLATION",
              message: "No previous view",
              requestId: "editor",
              retryable: false,
            },
          };
        }
        context.setView({ camera: previous });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.view.set",
      describe: () => "Set camera and selection",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        const view = readView(input);
        if (!view) return validationError("core.view.set requires a valid camera and selection");
        context.setView({ camera: view.camera, selection: liveSelection(context, view.selection) });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.view.frame",
      describe: () => "Focus object",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input) || typeof input["id"] !== "string")
          return validationError("Frame requires an object ID");
        const id = input["id"];
        const camera = frameCamera(context, id, 1);
        if (!camera || !validCamera(camera)) return validationError("Object cannot be framed");
        context.setView({ camera, selection: [id] });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.sections.present",
      describe: () => "Present sections",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input) || !presentationAction(input["action"]))
          return validationError("Invalid presentation action");
        const { action } = input;
        const current = context.view.presentation;
        if (action === "start" && current === null) {
          const order = orderedSections(context.session.snapshot().scene).map(({ id }) => id);
          const first = order[0];
          if (first === undefined) return validationError("No sections to present");
          const { camera, selection } = context.view;
          context.setView({
            ...presentationView(context, { id: first, order, previous: { camera, selection } }),
            selection: [],
          });
        } else if (current && action === "exit") {
          context.setView(presentationView(context, null));
        } else if (current && (action === "next" || action === "previous")) {
          const index = current.order.indexOf(current.id);
          const id = current.order[index + (action === "next" ? 1 : -1)];
          if (id !== undefined) context.setView(presentationView(context, { ...current, id }));
        }
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.select.set",
      describe: () => "Set selection",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (
          !isRecord(input) ||
          !Array.isArray(input["ids"]) ||
          !input["ids"].every((id): id is string => typeof id === "string")
        ) {
          return validationError("core.select.set requires { ids: string[] }");
        }
        context.setView({ selection: liveSelection(context, input["ids"]) });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.select.clear",
      describe: () => "Clear selection",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input)) {
          return validationError("core.select.clear requires an object input");
        }
        context.setView({ selection: [] });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.tool.set",
      describe: () => "Switch tool",
      availability: (): Availability => ({ available: true }),
      run(context, input) {
        if (!isRecord(input) || typeof input["tool"] !== "string" || input["tool"].length === 0) {
          return validationError("core.tool.set requires { tool: string }");
        }
        const toolId = input["tool"];
        if (!host.hasTool(toolId)) {
          return {
            ok: false,
            problem: {
              code: "NOT_FOUND",
              message: `Unknown tool ${toolId}`,
              requestId: "editor",
              retryable: false,
            },
          };
        }
        host.cancelActiveTool();
        context.setView({ tool: toolId });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.group.enter",
      describe: () => "Enter group",
      availability(context, input): Availability {
        if (!isRecord(input) || typeof input["id"] !== "string" || input["id"].length === 0) {
          return { available: false, reason: "Invalid group id" };
        }
        if (
          !enterPath(context.session.snapshot().scene.nodes, input["id"], context.view.groupPath)
        ) {
          return { available: false, reason: "Group is not a child of the current group" };
        }
        return { available: true };
      },
      run(context, input) {
        if (!isRecord(input) || typeof input["id"] !== "string" || input["id"].length === 0) {
          return validationError("core.group.enter requires { id: string }");
        }
        const groupPath = enterPath(
          context.session.snapshot().scene.nodes,
          input["id"],
          context.view.groupPath,
        );
        if (!groupPath) return validationError("Group is not a child of the current group");
        const previous = context.view.groupPath;
        for (const id of entryDepth.keys()) {
          if (!previous.includes(id)) entryDepth.delete(id);
        }
        entryDepth.set(input["id"], previous.length);
        context.setView({ groupPath });
        return { ok: true, value: { affected: [] } };
      },
    },
    {
      id: "core.group.exit",
      describe: () => "Exit group",
      availability: (context): Availability =>
        context.view.groupPath.length > 0
          ? { available: true }
          : { available: false, reason: "Not inside a group" },
      run(context, input) {
        if (!isRecord(input)) {
          return validationError("core.group.exit requires an object input");
        }
        const path = context.view.groupPath;
        const current = path.at(-1);
        const depth = current === undefined ? undefined : entryDepth.get(current);
        context.setView({
          groupPath:
            depth === undefined
              ? exitGroupPath(context.session.snapshot().scene.nodes, path)
              : path.slice(0, depth),
        });
        return { ok: true, value: { affected: [] } };
      },
    },
  ];

  commands.push(
    ...createObjectCommands(),
    moveToFrameCommand,
    createAssetInsertCommand(),
    createHistoryCommand("undo"),
    createHistoryCommand("redo"),
  );
  return {
    manifest: {
      id: "core",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: coreShapes.map((shape) => shape.type),
      commands: commands.map((command) => command.id),
      requires: [],
      optional: [],
    },
    activate(registry) {
      const cleanups = [
        registry.registerTool(coreSelectTool),
        registry.registerRules(coreRules),
        ...coreShapes.map((shape) => registry.registerShape(shape)),
      ];
      for (const cmd of commands) {
        cleanups.push(registry.registerCommand(cmd));
      }
      const firstErr = cleanups.find((res) => !res.ok);
      if (firstErr !== undefined) {
        return firstErr;
      }
      return {
        ok: true,
        value: () => {
          for (const res of cleanups) {
            if (res.ok) res.value();
          }
        },
      };
    },
  };
}
