import {
  connectorPorts,
  lockedNode,
  endpointPosition,
  attachConnectorEndpoints,
  type Editor,
  type ToolPointer,
} from "@blanco/editor";
import { snapGridPoint } from "@blanco/geometry";
import type { Endpoint, Id, JsonValue, Point, SceneEdge } from "@blanco/model";
import { size } from "@blanco/theme";
import type { SceneIndex } from "./scene-index";

interface Drag {
  readonly id: Id;
  readonly side: "a" | "b";
  readonly origin: Point;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function tolerance(pointer: ToolPointer, zoom: number): number {
  const radius = pointer.pointerType === "touch" ? size["port.hitTouch"] / 2 : size["port.hit"] / 2;
  return radius / zoom;
}

function targetFor(editor: Editor, index: SceneIndex, id: Id) {
  const found = index.get(id);
  if (found?.kind !== "node") return undefined;
  const { node, world } = found;
  const shape = editor.shape(node.type);
  return shape?.v === node.v ? { node, shape, world } : undefined;
}

function dropEndpoint(
  editor: Editor,
  index: SceneIndex,
  pointer: ToolPointer,
  side: Drag["side"],
): { end: Endpoint; automatic: boolean } {
  const { x, y } = pointer.world;
  const radius = tolerance(pointer, editor.view().camera.zoom);
  const point = editor.view().grid?.snap ? snapGridPoint(pointer.world) : pointer.world;

  // Hit testing already orders overlapping bodies by paint order. A body that
  // cannot receive this side must not expose a port on a shape underneath it.
  const body = pointer.targets.find((id) => index.get(id)?.kind === "node");
  const ids = body
    ? [body]
    : index
        .query({ minX: x - radius, minY: y - radius, maxX: x + radius, maxY: y + radius })
        .map((item) => item.id);
  let nearest = radius;
  let best: Endpoint = { kind: "point", ...point };
  for (const id of ids) {
    const target = targetFor(editor, index, id);
    if (!target || lockedNode(editor.session.snapshot().scene, target.node)) continue;
    const ports = connectorPorts(target, side === "a" ? "out" : "in");
    for (const port of ports) {
      const d = distance(pointer.world, port.fallback);
      if (d <= nearest) {
        best = port;
        nearest = d;
      }
    }
    if (body && best.kind === "point" && ports[0]) return { end: ports[0], automatic: true };
  }
  return { end: best, automatic: false };
}

function json(end: Endpoint): JsonValue {
  return end.kind === "point" ? { ...end } : { ...end, fallback: { ...end.fallback } };
}

/** Owns only selected connector handles. The stage continues to dispatch all other pointers. */
export function connectorEndpointDrag(
  editor: Editor,
  index: SceneIndex,
): {
  readonly begin: (pointer: ToolPointer) => boolean;
  readonly move: (pointer: ToolPointer) => void;
  readonly end: (pointer: ToolPointer) => void;
  readonly cancel: () => void;
  readonly preview: () =>
    | {
        readonly edge: SceneEdge;
        readonly a: Point;
        readonly b: Point;
        readonly receivingNode?: Id;
      }
    | undefined;
} {
  let drag: Drag | undefined;
  let current: ToolPointer | undefined;

  const cancel = (): void => {
    drag = undefined;
    current = undefined;
  };

  function change(pointer: ToolPointer) {
    if (!drag || distance(drag.origin, pointer.world) * editor.view().camera.zoom < 3)
      return undefined;
    const { id, side } = drag;
    const latest = editor.session.snapshot().scene.edges.find((edge) => edge.id === id);
    if (latest?.type !== "core.connector" || latest.v !== 1) return undefined;
    const moved = dropEndpoint(editor, index, pointer, side);
    const props = { ...latest.props };
    const flag = side === "a" ? "autoStart" : "autoEnd";
    if (moved.automatic) props[flag] = true;
    else if (side === "a") delete props["autoStart"];
    else delete props["autoEnd"];
    const edge = {
      ...latest,
      a: side === "a" ? moved.end : latest.a,
      b: side === "b" ? moved.end : latest.b,
      props,
    };
    const [a, b] = attachConnectorEndpoints(
      edge,
      (id) => targetFor(editor, index, id),
      editor.session.snapshot().scene.edges,
      id,
    );
    return {
      side,
      automatic: moved.automatic,
      edge: { ...edge, a, b },
      ...(moved.end.kind === "bound" ? { receivingNode: moved.end.target } : {}),
    };
  }

  return {
    begin(pointer) {
      const { selection, camera } = editor.view();
      if (selection.length !== 1 || editor.preview()?.connector) return false;
      const id = selection[0];
      const record = id === undefined ? undefined : index.get(id);
      if (record?.kind !== "edge" || record.edge.type !== "core.connector" || record.edge.v !== 1)
        return false;
      const a = distance(pointer.world, record.a);
      const b = distance(pointer.world, record.b);
      if (Math.min(a, b) > tolerance(pointer, camera.zoom)) return false;
      if (
        !editor.availability("core.edge.reattach", {
          id: record.edge.id,
          a: json(record.edge.a),
          b: json(record.edge.b),
        }).available
      )
        return false;
      drag = { id: record.edge.id, side: a <= b ? "a" : "b", origin: pointer.world };
      return true;
    },
    move(pointer) {
      current = pointer;
    },
    end(pointer) {
      const next = change(pointer);
      cancel();
      if (!next) return;
      const { edge, side } = next;
      editor.execute(
        "core.edge.reattach",
        {
          id: edge.id,
          a: json(edge.a),
          b: json(edge.b),
          ...(side === "a"
            ? { pinStart: !next.automatic, autoStart: next.automatic }
            : { pinEnd: !next.automatic, autoEnd: next.automatic }),
        },
        pointer.pointerType === "touch" ? "touch" : "host",
      );
    },
    cancel,
    preview() {
      const next = current && change(current);
      if (!next) return undefined;
      return { ...next, a: endpointPosition(next.edge.a), b: endpointPosition(next.edge.b) };
    },
  };
}
