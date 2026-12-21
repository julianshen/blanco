import { handleMetrics } from "@blanco/konva";
import { createSelectTransformTool } from "@blanco/editor";
import { phoneCorners, phoneHandleSize } from "./phone-resize";
import type { Camera, Editor, Plugin, ToolContext, ToolPointer } from "@blanco/editor";
import {
  applyTransform,
  invertTransform,
  pointInPose,
  screenToWorld,
  snapGridPose,
  thinPolyline,
  worldToScreen,
} from "@blanco/geometry";
import {
  UNTITLED_SECTION,
  type Endpoint,
  type JsonValue,
  type Id,
  type Point,
  type Problem,
  type SceneNode,
} from "@blanco/model";
import { size } from "@blanco/theme";
import { EDIT_TEXT_ID, fitCreatedText, editableNode } from "./canvas-editing";
import {
  connectNodes,
  connectorAim,
  connectorNodeName,
  type LinePreset,
} from "./connector-gesture";
import { isShapeType } from "./shape-choices";
import { DEFAULT_PEN_STYLE, type PenStyle } from "./pen-options";
import type { PlaceableType } from "./place-tool";
import {
  connectorNodePick,
  connectorPick,
  type ConnectorPick,
  localVector,
  movableNodes,
  nodeTransform,
  phonePortTolerance,
  phonePorts,
  type PhonePort,
} from "./phone-geometry";

import { phoneWorkspace } from "./phone-workspace";

export const PHONE_TOOL = "blanco.phone.select";
export type PhoneMode =
  "select" | "pan" | "multiple" | "connect" | "sticky" | "place" | "pen" | "plugin";
export type SheetHeight = "closed" | "peek" | "half" | "full";
export type PhoneMenu =
  "more" | "arrange" | "move" | "ports" | "selection" | "frames" | "connect-targets";

interface PhoneState {
  readonly mode: PhoneMode;
  readonly sheet: SheetHeight;
  readonly inspectorMode: "auto" | "manual" | "closed";
  readonly target: Id | null;
  readonly focusText: boolean;
  readonly editingSticky: boolean;
  readonly createdTarget: Id | null;
  /** A pan can hold the camera for the creation selection even after its sheet closes. */
  readonly creationCamera: "eligible" | "held" | null;
  readonly pluginLabel: string;
  readonly linePreset: LinePreset | undefined;
  readonly placeType: PlaceableType | null;
  readonly menu: PhoneMenu | null;
  readonly source: ConnectorPick | null;
  readonly ports: readonly PhonePort[];
  readonly message: string;
  readonly connection: { readonly id: Id; readonly name: string } | null;
}

interface Gesture {
  readonly camera: Camera;
  readonly start: Point;
  readonly target: Id | undefined;
  readonly nodes: readonly SceneNode[];
  readonly lineStart: ConnectorPick | null;
  readonly pan: boolean;
  readonly clear: () => void;
  moved: boolean;
  longPress: ReturnType<typeof setTimeout> | undefined;
}

const DOUBLE_TAP_MS = 350;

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
  inspect(id: Id, focusText?: boolean, newlyCreated?: boolean): void;
  select(id: Id): void;
  details(id: Id): void;
  close(): void;
  mode(next: PhoneMode): void;
  armLine(preset: LinePreset): void;
  armPlace(type: PlaceableType): void;
  activatePlugin(tool: string, label: string): void;
  choosePort(end: Endpoint): void;
  chooseConnectionTarget(node: SceneNode): void;
  connectFrom(node: SceneNode): void;
  report(problem: Problem): void;
  create(type: string, viewport: HTMLElement | null | undefined, openSheet?: boolean): void;
  preserveCameraOnPan(): void;
  setMulti(active: boolean): void;
  back(): boolean;
  reset(): void;
}

/** [draft] One gesture and one sheet stack per mounted editor. */
export function createPhoneInteraction(
  getEditor: () => Editor,
  canWrite: () => boolean,
  getPenStyle: () => PenStyle = () => DEFAULT_PEN_STYLE,
  isKeepPlacing: () => boolean = () => false,
  placementProps: (type: string) => Record<string, JsonValue> = () => ({}),
): PhoneInteraction {
  let state: PhoneState = {
    mode: "select",
    sheet: "closed",
    inspectorMode: "auto",
    target: null,
    focusText: false,
    editingSticky: false,
    createdTarget: null,
    creationCamera: null,
    pluginLabel: "",
    linePreset: undefined,
    placeType: null,
    menu: null,
    source: null,
    ports: [],
    message: "",
    connection: null,
  };
  let newAutoText: Id | null = null;
  const listeners = new Set<() => void>();
  let gesture: Gesture | null = null;
  let ink: {
    readonly node: SceneNode;
    readonly points: Point[];
    readonly flatPoints: number[];
    readonly style: PenStyle;
  } | null = null;
  const transform = createSelectTransformTool({
    id: PHONE_TOOL,
    metrics: handleMetrics,
    selectGroups: false,
  });
  let resize:
    | { context: ToolContext; offset: Point; start: Point; moved: boolean; target: Id | undefined }
    | undefined;
  const resizePointer = (pointer: ToolPointer, offset: Point): ToolPointer => ({
    ...pointer,
    world: { x: pointer.world.x + offset.x, y: pointer.world.y + offset.y },
  });
  let lastTap: { id: Id; screen: Point; time: number } | undefined;
  let multiTouch = false;

  const update = (patch: Partial<PhoneState>): void => {
    const next = { ...state, ...patch };
    const changedDetent = state.sheet !== "closed" && next.sheet !== state.sheet;
    if (state.createdTarget && changedDetent && !patch.createdTarget) {
      next.createdTarget = null;
    }
    if (next.target !== state.target || next.mode !== state.mode) {
      next.creationCamera = null;
      if (!patch.createdTarget) next.createdTarget = null;
    }
    if (patch.createdTarget) next.creationCamera = "eligible";
    if (
      newAutoText &&
      state.target === newAutoText &&
      (next.sheet === "closed" || next.target !== state.target)
    ) {
      const id = newAutoText;
      newAutoText = null;
      fitCreatedText(getEditor(), id);
    }
    state = next;
    for (const listener of listeners) listener();
  };
  const preserveCameraOnPan = (): void => {
    if (state.creationCamera === "eligible")
      update({ createdTarget: null, creationCamera: "held" });
  };
  const cancel = (): void => {
    if (resize) {
      transform.cancel(resize.context);
      resize = undefined;
    }
    ink = null;
    if (!gesture) return;
    const active = gesture;
    gesture = null;
    clearTimeout(active.longPress);
    active.clear();
  };
  const mode = (next: PhoneMode, linePreset?: LinePreset): void => {
    cancel();
    lastTap = undefined;
    if (state.mode === "plugin" && next !== "plugin") {
      getEditor().execute("core.tool.set", { tool: PHONE_TOOL }, "touch");
    }
    update({
      mode: next,
      linePreset,
      sheet: "closed",
      focusText: false,
      editingSticky: false,
      placeType: next === "sticky" ? "core.sticky" : null,
      menu: null,
      source: null,
      ports: [],
      message: "",
      connection: null,
    });
  };
  const armPlace = (type: PlaceableType): void => {
    cancel();
    lastTap = undefined;
    if (state.mode === "plugin") {
      getEditor().execute("core.tool.set", { tool: PHONE_TOOL }, "touch");
    }
    update({
      mode: type === "core.sticky" ? "sticky" : "place",
      placeType: type,
      linePreset: undefined,
      sheet: "closed",
      focusText: false,
      editingSticky: false,
      menu: null,
      source: null,
      ports: [],
      message: "",
      connection: null,
    });
  };
  const inspect = (id: Id, focusText = false, newlyCreated = false): void => {
    const editor = getEditor();
    editor.execute("core.select.set", { ids: [id] }, "touch");
    const editingSticky =
      focusText &&
      editor.session
        .snapshot()
        .scene.nodes.some((node) => node.id === id && node.type === "core.sticky");
    update({
      sheet: focusText ? "full" : "half",
      target: id,
      focusText,
      editingSticky,
      ...(newlyCreated ? { createdTarget: id } : {}),
      menu: null,
    });
  };
  const select = (id: Id): void => {
    const editor = getEditor();
    const node = editor.session.snapshot().scene.nodes.find((item) => item.id === id);
    const plugin = node && !node.type.startsWith("core.") && editor.shape(node.type)?.v === node.v;
    editor.execute("core.select.set", { ids: [id] }, "touch");
    update({
      sheet: plugin && state.inspectorMode !== "closed" ? "peek" : "closed",
      target: id,
      focusText: false,
      editingSticky: false,
      menu: null,
    });
  };
  const close = (): void => {
    update({ sheet: "closed", focusText: false, editingSticky: false });
  };
  const report = (problem: Problem): void => {
    update({ message: problem.message });
  };
  const chooseEndpoint = (end: ConnectorPick): void => {
    if (!canWrite()) return;
    if (!state.source) {
      update({ source: end, menu: null, ports: [], message: "" });
      return;
    }
    if (state.source.node !== undefined && state.source.node === end.node) {
      update({ message: "Choose another object" });
      return;
    }
    const editor = getEditor();
    const nodes = editor.session.snapshot().scene.nodes;
    const start = nodes.find(({ id }) => id === state.source?.node);
    const target = nodes.find(({ id }) => id === end.node);
    const result = connectNodes(editor, state.source, end, "touch", state.linePreset);
    if (!result.ok) report(result.problem);
    else {
      if (state.linePreset) mode("connect", state.linePreset);
      else mode("select");
      const id = editor.view().selection[0];
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem);
        else if (id && start && target && editor.view().selection.includes(id)) {
          const from = connectorNodeName(editor, start);
          const to = connectorNodeName(editor, target);
          update({
            message: `${from} connects to ${to}`,
            connection: { id, name: `Connector from ${from} to ${to}` },
          });
        }
      });
    }
  };
  const choosePort = (end: Endpoint): void => {
    chooseEndpoint(
      end.kind === "bound" ? { point: end.fallback, node: end.target, fixed: end } : { point: end },
    );
  };
  const connectTap = (targets: readonly Id[], point: Point): void => {
    const editor = getEditor();
    const direction = state.source ? "in" : "out";
    const pick = connectorPick(editor, targets, point, direction, phonePortTolerance);
    if (pick.node === undefined) {
      chooseEndpoint(pick);
      return;
    }
    const ports = phonePorts(editor, pick.node, point, direction);
    const closest = ports[0];
    if (!closest) chooseEndpoint(pick);
    else if (ports.length === 1) choosePort(closest.endpoint);
    else update({ menu: "ports", ports, message: "" });
  };
  const previewDestination = (context: ToolContext, pointer: ToolPointer): void => {
    const source = state.source ?? gesture?.lineStart;
    if (!source) return;
    const editor = getEditor();
    const targets = pointer.targets.filter((id) => id !== source.node);
    context.setPreview(
      connectorAim(
        editor,
        source,
        connectorPick(editor, targets, pointer.world, "in", phonePortTolerance),
        state.linePreset,
      ),
    );
  };
  const createAt = (type: string, world: Point, focusText: boolean, openSheet = true): void => {
    const editor = getEditor();
    const defaults = editor.shape(type)?.defaults().pose;
    if (!defaults || !canWrite()) return;
    const nodes = editor.session.snapshot().scene.nodes;
    const inverse = invertTransform(nodeTransform(nodes, editor.view().groupPath.at(-1) ?? null));
    if (!inverse.ok) return;
    const point = applyTransform(inverse.value, world);
    const result = editor.execute(
      "core.node.create",
      {
        type,
        pose: { x: point.x - defaults.w / 2, y: point.y - defaults.h / 2 },
        exact: true,
        placement: "point",
        props: placementProps(type),
        ...(type === "core.section" ? { texts: { title: UNTITLED_SECTION } } : {}),
      },
      "touch",
    );
    if (!result.ok) {
      report(result.problem);
      return;
    }
    if (
      (state.mode === "sticky" || state.mode === "place") &&
      !(type === "core.sticky" && isKeepPlacing())
    )
      mode("select");
    const id = editor.view().selection[0];
    if (id) {
      if (openSheet) inspect(id, focusText, true);
      else update({ target: id, createdTarget: id });
      if (type === "core.text") newAutoText = id;
    }
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) report(settled.problem);
    });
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
    if (state.mode === "sticky") createAt("core.sticky", point, true);
    else if (state.mode === "place" && state.placeType) {
      if (state.placeType === "core.text" && id !== undefined) {
        mode("select");
        if (canWrite()) inspect(id, true);
        else select(id);
      } else {
        createAt(state.placeType, point, true);
      }
    } else if (state.mode === "multiple") {
      if (id) toggle(id);
    } else if (state.mode === "select") {
      const { nodes, edges } = getEditor().session.snapshot().scene;
      const node = id && nodes.find((n) => n.id === id);
      if (
        node &&
        canWrite() &&
        (node.type === "core.sticky" || node.type === "core.text" || isShapeType(node.type)) &&
        editableNode(nodes, node.id)
      ) {
        const screen = worldToScreen(getEditor().view().camera, point);
        const time = performance.now();
        if (
          lastTap?.id === node.id &&
          time - lastTap.time <= DOUBLE_TAP_MS &&
          Math.hypot(screen.x - lastTap.screen.x, screen.y - lastTap.screen.y) <=
            size["hitTolerance.touch"]
        ) {
          lastTap = undefined;
          getEditor().execute(EDIT_TEXT_ID, node.id, "touch");
          return;
        }
        lastTap = { id: node.id, screen, time };
      } else lastTap = undefined;
      if (id && (nodes.some((node) => node.id === id) || edges.some((edge) => edge.id === id)))
        select(id);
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
    if (
      !active.moved &&
      active.target &&
      active.nodes.length &&
      !context.view.selection.includes(active.target)
    )
      select(active.target);
    lastTap = undefined;
    active.moved = true;
    clearTimeout(active.longPress);
    if (active.pan) {
      preserveCameraOnPan();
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
          const pose = { ...node.pose, x: node.pose.x + shift.x, y: node.pose.y + shift.y };
          return [
            {
              ...node,
              pose:
                context.view.grid?.snap && node.type !== "core.freehand"
                  ? snapGridPose(
                      pose,
                      node.parentId === null
                        ? undefined
                        : nodeTransform(scene.nodes, node.parentId),
                    )
                  : pose,
            },
          ];
        }),
        edges: [],
      });
    }
  };
  const inkPoint = (context: ToolContext, world: Point): void => {
    if (!ink) return;
    const { node, points, flatPoints } = ink;
    const inverse = invertTransform(
      nodeTransform(context.session.snapshot().scene.nodes, node.parentId),
    );
    if (!inverse.ok) return;
    const point = applyTransform(inverse.value, world);
    const previous = points.at(-1);
    if (previous?.x === point.x && previous.y === point.y) return;
    points.push(point);
    flatPoints.push(point.x, point.y);
    context.setPreview({
      nodes: [node],
      edges: [],
    });
  };
  const finishInk = (context: ToolContext, world: Point): void => {
    inkPoint(context, world);
    const activeInk = ink;
    const points = activeInk?.points;
    const first = points?.[0];
    cancel();
    if (!activeInk || !points || !first || points.length < 1 || !canWrite()) return;
    const thinned = points.length === 1 ? points : thinPolyline(points);
    const result = getEditor().execute(
      "core.node.create",
      {
        type: "core.freehand",
        pose: { x: first.x, y: first.y },
        props: {
          points: thinned.flatMap(({ x, y }) => [x - first.x, y - first.y]),
          width: activeInk.style.width,
          stroke: activeInk.style.stroke,
        },
      },
      "touch",
    );
    if (!result.ok) report(result.problem);
    else {
      context.setView({ selection: [] });
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem);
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
          const handlesVisible = !context.view.focus && getEditor().preview() === null;
          cancel();
          if (multiTouch) return;
          const target = pointer.targets[0];
          const camera = context.view.camera;
          const selectedId =
            context.view.selection.length === 1 ? context.view.selection[0] : undefined;
          if (
            handlesVisible &&
            state.mode === "select" &&
            state.sheet === "closed" &&
            !state.menu &&
            canWrite() &&
            selectedId !== undefined
          ) {
            const scene = context.session.snapshot().scene;
            const selected = editableNode(scene.nodes, selectedId);
            const screen = worldToScreen(camera, pointer.world);
            const corner =
              selected &&
              phoneCorners(scene.nodes, selected, camera).find(
                (h) =>
                  Math.abs(h.x - screen.x) <= phoneHandleSize / 2 &&
                  Math.abs(h.y - screen.y) <= phoneHandleSize / 2,
              );
            if (corner) {
              resize = {
                context,
                start: screen,
                moved: false,
                target,
                offset: {
                  x: corner.world.x - pointer.world.x,
                  y: corner.world.y - pointer.world.y,
                },
              };
              transform.onPointerDown(context, resizePointer(pointer, resize.offset));
              return;
            }
          }
          const nodes =
            state.mode === "select" && target !== undefined && canWrite()
              ? movableNodes(
                  context,
                  context.view.selection.includes(target) ? context.view.selection : [target],
                )
              : [];
          const active: Gesture = {
            camera,
            start: worldToScreen(camera, pointer.world),
            target,
            nodes,
            lineStart:
              state.linePreset && !state.source
                ? connectorPick(
                    getEditor(),
                    pointer.targets,
                    pointer.world,
                    "out",
                    phonePortTolerance,
                  )
                : null,
            pan:
              state.mode === "pan" ||
              ((state.mode === "select" || (state.mode === "connect" && !state.linePreset)) &&
                target === undefined),
            clear: () => {
              context.setPreview(null);
            },
            moved: false,
            longPress: undefined,
          };
          gesture = active;
          if (state.mode === "connect" && !active.pan) previewDestination(context, pointer);
          if (state.mode === "pen") {
            const shape = context.shape("core.freehand");
            if (shape && canWrite()) {
              const style = getPenStyle();
              const flatPoints: number[] = [];
              const defaults = shape.defaults();
              ink = {
                node: {
                  ...defaults,
                  props: {
                    ...defaults.props,
                    points: flatPoints,
                    width: style.width,
                    stroke: style.stroke,
                  },
                  id: context.newId(),
                  type: shape.type,
                  v: shape.v,
                  order: "a0",
                  parentId: context.view.groupPath.at(-1) ?? null,
                  assetIds: [],
                },
                points: [],
                flatPoints,
                style,
              };
              inkPoint(context, pointer.world);
            }
            return;
          }
          if (state.mode === "select" && target !== undefined) {
            active.longPress = setTimeout(() => {
              mode("multiple");
              const editor = getEditor();
              if (!editor.view().selection.includes(target)) toggle(target);
            }, 500);
          }
        },
        onPointerMove(context, pointer) {
          if (resize) {
            const screen = worldToScreen(context.view.camera, pointer.world);
            if (
              Math.hypot(screen.x - resize.start.x, screen.y - resize.start.y) >=
              size["hitTolerance.touch"]
            ) {
              lastTap = undefined;
              resize.moved = true;
            }
            if (resize.moved)
              transform.onPointerMove(context, resizePointer(pointer, resize.offset));
          } else if (state.mode === "pen") inkPoint(context, pointer.world);
          else if (state.mode === "connect" && gesture && !gesture.pan)
            previewDestination(context, pointer);
          else if (gesture) drag(gesture, context, deltaAt(gesture, context, pointer.world));
        },
        onPointerUp(context, pointer: ToolPointer) {
          if (resize) {
            const { offset, start, moved, target } = resize;
            resize = undefined;
            const screen = worldToScreen(context.view.camera, pointer.world);
            if (
              moved ||
              Math.hypot(screen.x - start.x, screen.y - start.y) >= size["hitTolerance.touch"]
            ) {
              lastTap = undefined;
              transform.onPointerUp(context, resizePointer(pointer, offset));
            } else {
              transform.cancel(context);
              tap(target, pointer.world);
            }
            return;
          }
          const active = gesture;
          if (!active) return;
          if (state.mode === "pen") {
            finishInk(context, pointer.world);
            return;
          }
          const delta = deltaAt(active, context, pointer.world);
          drag(active, context, delta);
          cancel();
          if (!active.moved) {
            if (state.mode === "connect") connectTap(pointer.targets, pointer.world);
            else if (state.mode === "place" && state.placeType === "core.text") {
              const { nodes } = context.session.snapshot().scene;
              const direct = pointer.targets.find((id) => {
                const node = nodes.find((item) => item.id === id);
                if (!node) return false;
                const inverse = invertTransform(nodeTransform(nodes, id));
                const bounds = context.shape(node.type)?.geometry.bounds(node) ?? {
                  ...node.pose,
                  x: 0,
                  y: 0,
                  r: 0,
                };
                return (
                  inverse.ok && pointInPose(bounds, applyTransform(inverse.value, pointer.world))
                );
              });
              tap(direct, pointer.world);
            } else tap(active.target, pointer.world);
          } else if (state.linePreset) {
            if (active.lineStart) chooseEndpoint(active.lineStart);
            chooseEndpoint(
              connectorPick(getEditor(), pointer.targets, pointer.world, "in", phonePortTolerance),
            );
          } else if (active.nodes.length && canWrite()) {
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
    select,
    details(id) {
      update({
        inspectorMode: "manual",
        target: id,
        sheet: "full",
        menu: null,
        focusText: false,
        editingSticky: false,
      });
    },
    close,
    mode,
    armLine(preset) {
      mode("connect", preset);
    },
    armPlace,
    activatePlugin(tool, label) {
      const result = getEditor().execute("core.tool.set", { tool }, "touch");
      if (!result.ok) report(result.problem);
      else {
        mode("plugin");
        update({ pluginLabel: label });
      }
    },
    choosePort,
    chooseConnectionTarget(node) {
      chooseEndpoint(connectorNodePick(getEditor(), node));
    },
    connectFrom(node) {
      mode("connect");
      chooseEndpoint(connectorNodePick(getEditor(), node));
    },
    report,
    create(type, viewport, openSheet = true) {
      const editor = getEditor();
      const area = viewport && phoneWorkspace(viewport);
      if (!area) return;
      const center = screenToWorld(editor.view().camera, {
        x: area.x + area.width / 2,
        y: area.y + area.height / 2,
      });
      if (center.ok) createAt(type, center.value, type === "core.text", openSheet);
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    preserveCameraOnPan,
    setMulti(active: boolean): void {
      multiTouch = active;
      if (active) {
        lastTap = undefined;
        cancel();
      }
    },
    back(): boolean {
      if (state.menu) {
        update({ menu: null });
      } else if (state.sheet !== "closed") {
        const sheet = previousHeight[state.sheet];
        update({
          sheet,
          ...(sheet === "closed" ? { inspectorMode: "closed" } : {}),
          focusText: false,
          editingSticky: sheet !== "closed" && state.editingSticky,
        });
      } else if (state.mode === "connect" && state.source && !state.linePreset) {
        update({ source: null, message: "" });
      } else if (state.mode !== "select") mode("select");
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
