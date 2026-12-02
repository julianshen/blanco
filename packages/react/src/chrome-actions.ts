import { connectorEndpoint, jsonEndpoint, nodeTransform } from "./phone-geometry";
import { applyTransform, invertTransform } from "@blanco/geometry";
import type {
  CommandSource,
  Editor,
  Plugin,
  ToolContext,
  ToolDefinition,
  ToolPointer,
} from "@blanco/editor";
import type { Endpoint, JsonValue, Point, SceneNode } from "@blanco/model";
import type { Settlement } from "@blanco/session";
import { size } from "@blanco/theme";
import { TEXT_TOOL_ID } from "./canvas-editing";

const PAN = "blanco.chrome.pan";
const CONNECTOR = "blanco.chrome.connector";
const PEN = "blanco.chrome.pen";

/** [draft] Tool switches use the tool ID as the remapping key. Other shortcuts use command IDs. */
export const BOARD_SHORTCUT_IDS = {
  select: "core.select",
  pan: PAN,
  text: TEXT_TOOL_ID,
  sticky: "core.node.create",
  escape: "core.group.exit",
  undo: "core.history.undo",
  redo: "core.history.redo",
  connector: CONNECTOR,
  pen: PEN,
} as const;

export const tools = {
  select: { name: "Select", icon: "↖", shortcut: "V" },
  pan: { name: "Hand", icon: "✥", shortcut: "H" },
  shape: { name: "Shapes", icon: "□", shortcut: "R" },
  sticky: { name: "Sticky note", icon: "▤", shortcut: "N" },
  text: { name: "Text", icon: "T", shortcut: "T" },
  connector: { name: "Connector", icon: "↗", shortcut: "C" },
  pen: { name: "Pen", icon: "✎", shortcut: "D" },
  section: { name: "Section", icon: "", shortcut: "" },
  escape: { name: "Exit current mode", icon: "↪", shortcut: "Esc" },
  undo: { name: "Undo", icon: "↶", shortcut: "Ctrl/Cmd+Z" },
  redo: { name: "Redo", icon: "↷", shortcut: "Ctrl/Cmd+Shift+Z" },
  fit: { name: "Fit", icon: "⛶", shortcut: "" },
  fitSelection: { name: "Fit selection", icon: "", shortcut: "" },
} as const;
export type Action = keyof typeof tools;

export function historyFeedback(action: "undo" | "redo", settlement: Settlement): string {
  if (settlement.outcome === "applied") return "";
  const skipped = settlement.skipped
    .map(({ field, reason }) => `${field === "pose" ? "Position" : field} · ${reason}`)
    .join("; ");
  const outcome =
    settlement.outcome === "noop"
      ? action === "undo"
        ? "Nothing was undone."
        : "Nothing was redone."
      : action === "undo"
        ? "Part of the change was undone."
        : "Part of the change was redone.";
  return skipped ? `${outcome} ${skipped}` : outcome;
}

export const shapes = [
  ["core.rect", "Rectangle"],
  ["core.ellipse", "Ellipse"],
  ["core.diamond", "Diamond"],
] as const;
export type ShapeType = (typeof shapes)[number][0];

interface Command {
  readonly id: string;
  readonly input: JsonValue;
}

/** [draft] Create buttons add one object at a spaced position in the current group. */
export function actionCommand(
  action: Action,
  editor: Editor,
  selectTool: string,
  shape: ShapeType,
): Command {
  switch (action) {
    case "select":
      return { id: "core.tool.set", input: { tool: selectTool } };
    case "pan":
    case "text":
    case "connector":
    case "pen":
      return { id: "core.tool.set", input: { tool: BOARD_SHORTCUT_IDS[action] } };
    case "escape":
      return editor.view().groupPath.length
        ? { id: "core.group.exit", input: {} }
        : { id: "core.tool.set", input: { tool: selectTool } };
    case "undo":
    case "redo":
      return { id: BOARD_SHORTCUT_IDS[action], input: {} };
    case "fit":
      return { id: "core.view.fit", input: { target: "board" } };
    case "fitSelection":
      return { id: "core.view.fit", input: { target: "selection" } };
    case "sticky":
    case "section":
    case "shape": {
      const scene = editor.session.snapshot().scene;
      const activeGroup = editor.view().groupPath.at(-1) ?? null;
      const n = scene.nodes.filter((node) => node.parentId === activeGroup).length;
      const unit = size["header.height"];
      const type =
        action === "sticky" ? "core.sticky" : action === "section" ? "core.section" : shape;
      return {
        id: "core.node.create",
        input: {
          type,
          pose: { x: unit * (3 + (n % 3) * 5), y: unit * (3 + Math.floor(n / 3) * 4) },
        },
      };
    }
  }
}

function penTool(execute: Parameters<typeof chromeTools>[0]): ToolDefinition {
  let stroke: { readonly node: SceneNode; readonly points: Point[] } | null = null;
  const append = (context: ToolContext, pointer: ToolPointer) => {
    if (!stroke) return;
    const { node, points } = stroke;
    const inverse = invertTransform(
      nodeTransform(context.session.snapshot().scene.nodes, node.parentId),
    );
    const point = inverse.ok ? applyTransform(inverse.value, pointer.world) : pointer.world;
    const last = points.at(-1);
    if (last?.x === point.x && last.y === point.y) return;
    points.push(point);
    context.setPreview({
      nodes: [{ ...node, props: { ...node.props, points: points.flatMap(({ x, y }) => [x, y]) } }],
      edges: [],
    });
  };
  return {
    id: PEN,
    onPointerDown(context, pointer) {
      const definition = context.shape("core.freehand");
      if (!definition || (pointer.buttons & 1) === 0) return;
      stroke = {
        node: {
          ...definition.defaults(),
          id: context.newId(),
          type: definition.type,
          v: definition.v,
          order: "a0",
          parentId: context.view.groupPath.at(-1) ?? null,
          assetIds: [],
        },
        points: [],
      };
      append(context, pointer);
    },
    onPointerMove: append,
    onPointerUp(context, pointer) {
      append(context, pointer);
      context.setPreview(null);
      const finished = stroke;
      stroke = null;
      const first = finished?.points[0];
      if (!finished || !first || finished.points.length < 2) return;
      const { x, y } = first;
      execute(
        "core.node.create",
        {
          type: finished.node.type,
          pose: { x, y },
          props: { points: finished.points.flatMap((point) => [point.x - x, point.y - y]) },
        },
        "toolbar",
      );
    },
    cancel(context) {
      stroke = null;
      context.setPreview(null);
    },
  };
}

/** [draft] Camera pan, a port-aware connector, and freehand drawing. */
export function chromeTools(
  execute: (id: string, input: JsonValue, source: CommandSource) => void,
  currentEditor: () => Editor,
): Plugin {
  let grabbed: Point | null = null;
  let start: { readonly point: Point; readonly endpoint: Endpoint } | null = null;
  let continuing = false;
  const dragPan = (context: ToolContext, pointer: ToolPointer): void => {
    if (!grabbed) return;
    const { camera } = context.view;
    const offsetX = camera.offsetX + (pointer.world.x - grabbed.x) * camera.zoom;
    const offsetY = camera.offsetY + (pointer.world.y - grabbed.y) * camera.zoom;
    if (Number.isFinite(offsetX) && Number.isFinite(offsetY))
      context.setView({ camera: { ...camera, offsetX, offsetY } });
  };
  const pan: ToolDefinition = {
    id: PAN,
    onPointerDown(_context, pointer) {
      grabbed = pointer.world;
    },
    onPointerMove: dragPan,
    onPointerUp(context, pointer) {
      dragPan(context, pointer);
      grabbed = null;
    },
    cancel() {
      grabbed = null;
    },
  };
  const connector: ToolDefinition = {
    id: CONNECTOR,
    onPointerDown(_context, pointer) {
      continuing = start !== null;
      start ??= {
        point: pointer.world,
        endpoint: connectorEndpoint(currentEditor(), pointer.targets, pointer.world, "out"),
      };
    },
    onPointerMove: () => undefined, // Only the confirmed endpoints are used.
    onPointerUp({ view }, pointer) {
      if (!start) return;
      const distance =
        Math.hypot(start.point.x - pointer.world.x, start.point.y - pointer.world.y) *
        view.camera.zoom;
      if (!continuing && distance < size["hitTolerance.mouse"]) return;
      const a = start.endpoint;
      start = null;
      if (distance > 0)
        execute(
          "core.edge.connect",
          {
            a: jsonEndpoint(a),
            b: jsonEndpoint(
              connectorEndpoint(currentEditor(), pointer.targets, pointer.world, "in"),
            ),
          },
          "toolbar",
        );
    },
    cancel() {
      start = null;
      continuing = false;
    },
  };
  return {
    manifest: {
      id: "blanco.chrome",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      const first = registry.registerTool(pan);
      if (!first.ok) return first;
      const second = registry.registerTool(connector);
      if (!second.ok) {
        first.value();
        return second;
      }
      const third = registry.registerTool(penTool(execute));
      if (!third.ok) {
        second.value();
        first.value();
        return third;
      }
      return {
        ok: true,
        value: () => {
          third.value();
          second.value();
          first.value();
        },
      };
    },
  };
}

/** [draft] Each button or shortcut adjusts the scale by one reciprocal step. */
export const zoomInFactor = 1.25;
