import {
  connectorPorts,
  endpointPosition,
  resolveConnectorEndpoints,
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
  const radius = pointer.pointerType === "touch" ? size["target.min"] / 2 : size.space["2"] + 1;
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
): Endpoint {
  const { x, y } = pointer.world;
  const radius = tolerance(pointer, editor.view().camera.zoom);
  let best: Endpoint | undefined;
  let nearest = radius;
  for (const item of index.query({
    minX: x - radius,
    minY: y - radius,
    maxX: x + radius,
    maxY: y + radius,
  })) {
    const target = targetFor(editor, index, item.id);
    if (!target) continue;
    for (const port of connectorPorts(target, side === "a" ? "out" : "in")) {
      const offset = distance(pointer.world, port.fallback);
      if (offset > nearest) continue;
      best = port;
      nearest = offset;
    }
  }
  const point = editor.view().grid?.snap ? snapGridPoint(pointer.world) : pointer.world;
  return best ?? { kind: "point", ...point };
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
    { readonly edge: SceneEdge; readonly a: Point; readonly b: Point } | undefined;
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
    if (side === "a") delete props["autoStart"];
    else delete props["autoEnd"];
    return {
      side,
      edge: {
        ...latest,
        a: side === "a" ? moved : latest.a,
        b: side === "b" ? moved : latest.b,
        props,
      },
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
          pinStart: side === "a",
          pinEnd: side === "b",
        },
        pointer.pointerType === "touch" ? "touch" : "host",
      );
    },
    cancel,
    preview() {
      const next = current && change(current);
      if (!next) return undefined;
      const [a, b] = resolveConnectorEndpoints(next.edge, (id) => targetFor(editor, index, id));
      return { edge: next.edge, a: endpointPosition(a), b: endpointPosition(b) };
    },
  };
}
