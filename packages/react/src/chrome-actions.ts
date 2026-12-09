import { nodeTransform } from "./phone-geometry";
import { CONNECTOR } from "./connector-gesture";
import { freeInsertPose } from "@blanco/editor";
import { applyTransform, invertTransform, thinPolyline } from "@blanco/geometry";
import type {
  CommandSource,
  Editor,
  Plugin,
  ToolContext,
  ToolDefinition,
  ToolPointer,
} from "@blanco/editor";
import { UNTITLED_SECTION, type JsonValue, type Point, type SceneNode } from "@blanco/model";
import type { Settlement } from "@blanco/session";
import { TEXT_TOOL_ID } from "./canvas-editing";
import { DEFAULT_PEN_STYLE, type PenStyle } from "./pen-options";

const PAN = "blanco.chrome.pan";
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
  section: { name: "Section", icon: "", shortcut: "F" },
  escape: { name: "Exit current mode", icon: "↪", shortcut: "Esc" },
  undo: { name: "Undo", icon: "↶", shortcut: "Ctrl/Cmd+Z" },
  redo: { name: "Redo", icon: "↷", shortcut: "Ctrl/Cmd+Shift+Z" },
  fit: { name: "Fit", icon: "⛶", shortcut: "Shift+1" },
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
    case "escape": {
      const view = editor.view();
      if (view.tool !== selectTool) return { id: "core.tool.set", input: { tool: selectTool } };
      if (view.selection.length > 0) return { id: "core.select.set", input: { ids: [] } };
      return view.groupPath.length
        ? { id: "core.group.exit", input: {} }
        : { id: "core.tool.set", input: { tool: selectTool } };
    }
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
      const type =
        action === "sticky" ? "core.sticky" : action === "section" ? "core.section" : shape;
      const pose = editor.shape(type)?.defaults().pose ?? { w: 160, h: 160 };
      const view = editor.view();
      const viewport = editor.viewport() ?? { width: 0, height: 0 };
      const centre = {
        x: (viewport.width / 2 - view.camera.offsetX) / view.camera.zoom,
        y: (viewport.height / 2 - view.camera.offsetY) / view.camera.zoom,
      };
      const placed = freeInsertPose(scene, {
        parentId: activeGroup,
        centre,
        size: { w: pose.w, h: pose.h },
      });
      return {
        id: "core.node.create",
        input: {
          type,
          pose: { x: placed.x, y: placed.y },
          ...(action === "section" ? { texts: { title: UNTITLED_SECTION } } : {}),
        },
      };
    }
  }
}

export function penTool(
  execute: Parameters<typeof chromeTools>[0],
  getPenStyle: () => PenStyle = () => DEFAULT_PEN_STYLE,
): ToolDefinition {
  let stroke: {
    readonly node: SceneNode;
    readonly points: Point[];
    readonly flatPoints: number[];
    readonly style: PenStyle;
  } | null = null;
  const append = (context: ToolContext, pointer: ToolPointer) => {
    if (!stroke) return;
    const { node, points, flatPoints } = stroke;
    const inverse = invertTransform(
      nodeTransform(context.session.snapshot().scene.nodes, node.parentId),
    );
    const point = inverse.ok ? applyTransform(inverse.value, pointer.world) : pointer.world;
    const last = points.at(-1);
    if (last?.x === point.x && last.y === point.y) return;
    points.push(point);
    flatPoints.push(point.x, point.y);
    context.setPreview({
      nodes: [node],
      edges: [],
    });
  };
  return {
    id: PEN,
    onPointerDown(context, pointer) {
      const definition = context.shape("core.freehand");
      if (!definition || (pointer.buttons & 1) === 0) return;
      const style = getPenStyle();
      const flatPoints: number[] = [];
      const defaults = definition.defaults();
      stroke = {
        node: {
          ...defaults,
          props: {
            ...defaults.props,
            points: flatPoints,
            width: style.width,
            stroke: style.stroke,
          },
          id: context.newId(),
          type: definition.type,
          v: definition.v,
          order: "a0",
          parentId: context.view.groupPath.at(-1) ?? null,
          assetIds: [],
        },
        points: [],
        flatPoints,
        style,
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
      if (!finished || !first || finished.points.length < 1) return;
      const thinned =
        finished.points.length === 1 ? finished.points : thinPolyline(finished.points);
      const { x, y } = first;
      execute(
        "core.node.create",
        {
          type: finished.node.type,
          pose: { x, y },
          props: {
            points: thinned.flatMap((point) => [point.x - x, point.y - y]),
            width: finished.style.width,
            stroke: finished.style.stroke,
          },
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
  connector: ToolDefinition,
  getPenStyle: () => PenStyle = () => DEFAULT_PEN_STYLE,
): Plugin {
  let grabbed: Point | null = null;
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
      const third = registry.registerTool(penTool(execute, getPenStyle));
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
