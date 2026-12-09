import { endpointPosition, attachConnectorEndpoints } from "@blanco/editor";
import type {
  CommandOutcome,
  CommandSource,
  Editor,
  Preview,
  ToolDefinition,
  ToolPointer,
} from "@blanco/editor";
import { snapGridPoint } from "@blanco/geometry";
import type { Endpoint, Point, Problem, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import {
  connectorNodePick,
  connectorPick,
  connectorSourcePorts,
  jsonEndpoint,
  nodeTransform,
  resolveConnectorPick,
  type ConnectorPick,
} from "./phone-geometry";

export const CONNECTOR = "blanco.chrome.connector";

export function connectorNodeName(editor: Editor, node: SceneNode): string {
  return editor.shape(node.type)?.accessibleName(node) ?? "Object";
}

function route(editor: Editor, start: ConnectorPick, end: ConnectorPick) {
  const props = {
    ...(start.node && !start.fixed ? { autoStart: true } : {}),
    ...(end.node && !end.fixed ? { autoEnd: true } : {}),
  };
  const { nodes, edges } = editor.session.snapshot().scene;
  const [a, b] = attachConnectorEndpoints(
    {
      type: "core.connector",
      v: 1,
      a: resolveConnectorPick(editor, start, end.point, "out"),
      b: resolveConnectorPick(editor, end, start.point, "in"),
      props,
    },
    (id) => {
      const node = nodes.find((node) => node.id === id);
      const shape = node && editor.shape(node.type);
      return node && shape?.v === node.v
        ? { node, shape, world: nodeTransform(nodes, id) }
        : undefined;
    },
    edges,
    undefined,
    start.named || end.named
      ? Math.max(
          2 * size.space["3"],
          (2 * size["connector.endpointRadius"]) / editor.view().camera.zoom,
        )
      : 0,
  );
  return { a, b, props };
}

export function connectNodes(
  editor: Editor,
  start: ConnectorPick,
  end: ConnectorPick,
  source: CommandSource,
): ReturnType<Editor["execute"]> {
  const { a, b, props } = route(editor, start, end);
  return editor.execute(
    "core.edge.connect",
    {
      a: jsonEndpoint(a),
      b: jsonEndpoint(b),
      props,
      select: true,
    },
    source,
  );
}

interface PendingChoice {
  readonly confirmed: (outcome: CommandOutcome, from: string, to: string) => void;
  readonly problem: (problem: Problem) => void;
}

function pointOf(endpoint: Endpoint, snap: boolean): Point {
  return endpoint.kind === "point" && snap ? snapGridPoint(endpoint) : endpointPosition(endpoint);
}

export function connectorAim(editor: Editor, start: ConnectorPick, end: ConnectorPick): Preview {
  const { a, b } = route(editor, start, end);
  const snap = editor.view().grid?.snap === true;
  return {
    nodes: [],
    edges: [],
    connector: {
      kind: "path",
      a: pointOf(a, snap),
      b: pointOf(b, snap),
      ...(b.kind === "bound" ? { receivingNode: b.target } : {}),
    },
  };
}

export interface ConnectorGesture {
  readonly tool: ToolDefinition;
  from(node: SceneNode, options: PendingChoice): boolean;
  choose(node: SceneNode): void;
  close(): void;
}

export function createConnectorGesture(
  getEditor: () => Editor,
  selectTool: () => string,
): ConnectorGesture {
  let start: ConnectorPick | null = null;
  let continuing = false;
  let choice: PendingChoice | null = null;
  const reset = (): void => {
    start = null;
    continuing = false;
    choice = null;
  };
  const confirm = (end: ConnectorPick, source: CommandSource): void => {
    if (!start || (start.node !== undefined && start.node === end.node)) return;
    if (choice && end.node === undefined) return;
    const editor = getEditor();
    const scene = editor.session.snapshot().scene;
    const from = scene.nodes.find(({ id }) => id === start?.node);
    const to = scene.nodes.find(({ id }) => id === end.node);
    if (choice && (!from || !to)) return;
    const result = connectNodes(editor, start, end, source);
    if (!result.ok) {
      choice?.problem(result.problem);
      return;
    }
    if (from && to)
      choice?.confirmed(
        result.value,
        connectorNodeName(editor, from),
        connectorNodeName(editor, to),
      );
    editor.execute("core.tool.set", { tool: selectTool() }, source);
  };
  const receive = (pointer: ToolPointer): ConnectorPick => {
    const targets = pointer.targets.filter((id) => id !== start?.node);
    return connectorPick(getEditor(), targets, pointer.world, "in");
  };
  const tool: ToolDefinition = {
    id: CONNECTOR,
    onPointerDown(context, pointer) {
      continuing = start !== null;
      if (!start) {
        start = connectorPick(getEditor(), pointer.targets, pointer.world, "out");
        context.setPreview(null);
      }
    },
    onPointerMove(context, pointer) {
      const editor = getEditor();
      if (start) context.setPreview(connectorAim(editor, start, receive(pointer)));
      else {
        const { node } = connectorPick(editor, pointer.targets, pointer.world, "out");
        context.setPreview(
          node === undefined
            ? null
            : {
                nodes: [],
                edges: [],
                connector: {
                  kind: "ports",
                  points: connectorSourcePorts(editor, node, pointer.world),
                },
              },
        );
      }
    },
    onPointerUp({ view }, pointer) {
      if (!start) return;
      const distance =
        Math.hypot(start.point.x - pointer.world.x, start.point.y - pointer.world.y) *
        view.camera.zoom;
      if (continuing || distance >= size["hitTolerance.mouse"]) {
        const end = receive(pointer);
        if (distance > 0) confirm(end, "toolbar");
      }
    },
    cancel: reset,
  };
  return {
    tool,
    from(node: SceneNode, options: PendingChoice): boolean {
      const editor = getEditor();
      if (!editor.execute("core.tool.set", { tool: CONNECTOR }, "menu").ok) return false;
      start = connectorNodePick(editor, node);
      choice = options;
      return true;
    },
    choose(node: SceneNode): void {
      confirm(connectorNodePick(getEditor(), node), "menu");
    },
    close(): void {
      const editor = getEditor();
      if (editor.view().tool === CONNECTOR)
        editor.execute("core.tool.set", { tool: selectTool() }, "menu");
    },
  };
}
