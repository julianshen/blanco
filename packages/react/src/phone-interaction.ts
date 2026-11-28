import type { Camera, Editor, Plugin, ToolContext, ToolPointer } from "@blanco/editor";
import { applyTransform, invertTransform, screenToWorld, worldToScreen } from "@blanco/geometry";
import type { Endpoint, Id, JsonValue, Point, Problem, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import {
  localVector,
  movableNodes,
  nodeTransform,
  phonePorts,
  type PhonePort,
} from "./phone-geometry";

export const PHONE_TOOL = "blanco.phone.select";
export type PhoneMode = "select" | "pan" | "multiple" | "connect";
export type SheetHeight = "closed" | "peek" | "half" | "full";
export type PhoneMenu = "insert" | "more" | "arrange" | "objects" | "search" | "ports";

interface PhoneState {
  readonly mode: PhoneMode;
  readonly sheet: SheetHeight;
  readonly target: Id | null;
  readonly focusText: boolean;
  readonly menu: PhoneMenu | null;
  readonly source: Endpoint | null;
  readonly ports: readonly PhonePort[];
  readonly message: string;
}

interface Gesture {
  readonly camera: Camera;
  readonly start: Point;
  readonly target: Id | undefined;
  readonly nodes: readonly SceneNode[];
  readonly pan: boolean;
  readonly clear: () => void;
  moved: boolean;
  longPress: ReturnType<typeof setTimeout> | undefined;
}

const previousHeight: Readonly<Record<SheetHeight, SheetHeight>> = {
  closed: "closed",
  peek: "closed",
  half: "peek",
  full: "half",
};

export interface PhoneInteraction {
  readonly plugin: Plugin;
  readonly read: () => PhoneState;
  readonly subscribe: (listener: () => void) => () => void;
  update(patch: Partial<PhoneState>): void;
  inspect(id: Id, focusText?: boolean): void;
  close(): void;
  mode(next: PhoneMode): void;
  choosePort(end: Endpoint): void;
  report(problem: Problem): void;
  create(
    type: string,
    viewport: Pick<HTMLElement, "clientWidth" | "clientHeight"> | null | undefined,
  ): void;
  setMulti(active: boolean): void;
  back(): boolean;
  reset(): void;
}

function jsonEndpoint(end: Endpoint): JsonValue {
  return end.kind === "point" ? { ...end } : { ...end, fallback: { ...end.fallback } };
}

/** [draft] One gesture and one sheet stack per mounted editor. */
export function createPhoneInteraction(
  getEditor: () => Editor,
  canWrite: () => boolean,
): PhoneInteraction {
  let state: PhoneState = {
    mode: "select",
    sheet: "closed",
    target: null,
    focusText: false,
    menu: null,
    source: null,
    ports: [],
    message: "",
  };
  const listeners = new Set<() => void>();
  let gesture: Gesture | null = null;
  let multiTouch = false;

  const update = (patch: Partial<PhoneState>): void => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const cancel = (): void => {
    if (!gesture) return;
    const active = gesture;
    gesture = null;
    clearTimeout(active.longPress);
    active.clear();
  };
  const mode = (next: PhoneMode): void => {
    cancel();
    update({
      mode: next,
      sheet: "closed",
      focusText: false,
      menu: null,
      source: null,
      ports: [],
      message: "",
    });
  };
  const inspect = (id: Id, focusText = false): void => {
    getEditor().execute("core.select.set", { ids: [id] }, "touch");
    update({ sheet: focusText ? "full" : "half", target: id, focusText, menu: null });
  };
  const close = (): void => {
    update({ sheet: "closed", focusText: false });
  };
  const report = (problem: Problem): void => {
    update({ message: problem.message });
  };
  const choosePort = (end: Endpoint): void => {
    if (!state.source) {
      update({ source: end, menu: null, ports: [], message: "" });
      return;
    }
    if (
      state.source.kind === "bound" &&
      end.kind === "bound" &&
      state.source.target === end.target
    ) {
      update({ message: "Choose another object" });
      return;
    }
    const result = getEditor().execute(
      "core.edge.connect",
      { a: jsonEndpoint(state.source), b: jsonEndpoint(end) },
      "touch",
    );
    if (!result.ok) report(result.problem);
    else {
      mode("select");
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem);
      });
    }
  };
  const connectTap = (id: Id | undefined, point: Point): void => {
    if (!id) {
      update({ message: "Tap an object to choose a port" });
      return;
    }
    const ports = phonePorts(getEditor(), id, point, state.source ? "in" : "out");
    const closest = ports[0];
    if (!closest) {
      update({ message: "This object has no available port" });
    } else if (ports.length === 1) choosePort(closest.endpoint);
    else update({ menu: "ports", ports, message: "" });
  };
  const toggle = (id: Id): void => {
    const editor = getEditor();
    const ids = editor.view().selection;
    editor.execute(
      "core.select.set",
      {
        ids: ids.includes(id) ? ids.filter((selected) => selected !== id) : [...ids, id],
      },
      "touch",
    );
  };
  const tap = (id: Id | undefined, point: Point): void => {
    if (state.mode === "connect") connectTap(id, point);
    else if (state.mode === "multiple") {
      if (id) toggle(id);
    } else if (state.mode === "select") {
      const exists = getEditor()
        .session.snapshot()
        .scene.nodes.some((node) => node.id === id);
      if (id && exists) inspect(id);
      else {
        getEditor().execute("core.select.set", { ids: id ? [id] : [] }, "touch");
        update({ sheet: "closed", target: null, focusText: false });
      }
    }
  };
  const deltaAt = (active: Gesture, context: ToolContext, point: Point): Point => {
    const screen = worldToScreen(context.view.camera, point);
    return { x: screen.x - active.start.x, y: screen.y - active.start.y };
  };
  const drag = (active: Gesture, context: ToolContext, delta: Point): void => {
    if (!active.moved && Math.hypot(delta.x, delta.y) < size["hitTolerance.touch"]) return;
    active.moved = true;
    clearTimeout(active.longPress);
    if (active.pan) {
      context.setView({
        camera: {
          ...active.camera,
          offsetX: active.camera.offsetX + delta.x,
          offsetY: active.camera.offsetY + delta.y,
        },
      });
    } else if (active.nodes.length && canWrite()) {
      const world = { x: delta.x / active.camera.zoom, y: delta.y / active.camera.zoom };
      const scene = context.session.snapshot().scene;
      context.setPreview({
        nodes: active.nodes.flatMap(({ id }) => {
          const node = scene.nodes.find((current) => current.id === id);
          if (!node) return [];
          const shift = localVector(scene.nodes, node.parentId, world);
          return [
            { ...node, pose: { ...node.pose, x: node.pose.x + shift.x, y: node.pose.y + shift.y } },
          ];
        }),
        edges: [],
      });
    }
  };
  const plugin: Plugin = {
    manifest: {
      id: "blanco.phone",
      version: "1.0.0",
      sdkMajor: 1,
      shapeTypes: [],
      commands: [],
      requires: [],
      optional: [],
    },
    activate(registry) {
      return registry.registerTool({
        id: PHONE_TOOL,
        onPointerDown(context, pointer) {
          cancel();
          if (multiTouch) return;
          const target = pointer.targets[0];
          const camera = context.view.camera;
          const nodes =
            state.mode === "select" &&
            target !== undefined &&
            context.view.selection.includes(target) &&
            canWrite()
              ? movableNodes(context)
              : [];
          const active: Gesture = {
            camera,
            start: worldToScreen(camera, pointer.world),
            target,
            nodes,
            pan: state.mode === "pan" || (state.mode === "select" && target === undefined),
            clear: () => {
              context.setPreview(null);
            },
            moved: false,
            longPress: undefined,
          };
          gesture = active;
          if (state.mode === "select" && target !== undefined) {
            active.longPress = setTimeout(() => {
              mode("multiple");
              const editor = getEditor();
              if (!editor.view().selection.includes(target)) toggle(target);
            }, 500);
          }
        },
        onPointerMove(context, pointer) {
          if (gesture) drag(gesture, context, deltaAt(gesture, context, pointer.world));
        },
        onPointerUp(context, pointer: ToolPointer) {
          const active = gesture;
          if (!active) return;
          const delta = deltaAt(active, context, pointer.world);
          drag(active, context, delta);
          cancel();
          if (!active.moved) tap(active.target, pointer.world);
          else if (active.nodes.length && canWrite()) {
            const result = getEditor().execute(
              "core.node.move",
              {
                ids: active.nodes.map((node) => node.id),
                delta: { x: delta.x / active.camera.zoom, y: delta.y / active.camera.zoom },
              },
              "touch",
            );
            if (!result.ok) report(result.problem);
            else
              void result.value.receipt?.settled.then((settled) => {
                if (!settled.ok) report(settled.problem);
              });
          }
        },
        cancel,
      });
    },
  };

  return {
    plugin,
    read: () => state,
    update,
    inspect,
    close,
    mode,
    choosePort,
    report,
    create(type, viewport) {
      const editor = getEditor();
      const defaults = editor.shape(type)?.defaults().pose;
      if (!viewport || !defaults || !canWrite()) return;
      const view = editor.view();
      const nodes = editor.session.snapshot().scene.nodes;
      const center = screenToWorld(view.camera, {
        x: viewport.clientWidth / 2,
        y: Math.max(size["header.height"], viewport.clientHeight / 2 - size["target.min"]),
      });
      const inverse = invertTransform(nodeTransform(nodes, view.groupPath.at(-1) ?? null));
      if (!center.ok || !inverse.ok) return;
      const point = applyTransform(inverse.value, center.value);
      const result = editor.execute(
        "core.node.create",
        {
          type,
          pose: { x: point.x - defaults.w / 2, y: point.y - defaults.h / 2 },
        },
        "touch",
      );
      if (!result.ok) {
        report(result.problem);
        return;
      }
      const id = editor.view().selection[0];
      if (id) inspect(id, type === "core.text");
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem);
      });
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setMulti(active: boolean): void {
      multiTouch = active;
      if (active) cancel();
    },
    back(): boolean {
      if (state.menu) {
        const parent =
          state.menu === "arrange" || state.menu === "ports"
            ? null
            : state.menu === "objects" || state.menu === "search"
              ? "more"
              : null;
        update({ menu: parent });
      } else if (state.sheet !== "closed") {
        update({ sheet: previousHeight[state.sheet], focusText: false });
      } else if (state.mode === "connect" && state.source) {
        update({ source: null, message: "" });
      } else if (state.mode === "multiple" || state.mode === "connect") mode("select");
      else return false;
      return true;
    },
    reset(): void {
      multiTouch = false;
      mode("select");
      close();
      update({ target: null });
    },
  };
}
