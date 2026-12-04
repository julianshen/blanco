import { applyTransform, connectorPath, type Transform } from "@blanco/geometry";
import type { Endpoint, Id, Point, SceneEdge, SceneNode } from "@blanco/model";
import type { ShapeDefinition } from "./contracts";

export interface ConnectorTarget {
  readonly node: SceneNode;
  readonly world: Transform;
  readonly shape: ShapeDefinition;
}

type BoundPort = Extract<Endpoint, { kind: "bound" }>;
type RoutedEdge = Pick<SceneEdge, "type" | "v" | "a" | "b" | "props">;
type TargetLookup = (id: Id) => ConnectorTarget | undefined;

interface Candidate {
  readonly end: Endpoint;
  readonly normal?: Point;
}

export function endpointPosition(end: Endpoint): Point {
  return end.kind === "point" ? { x: end.x, y: end.y } : end.fallback;
}

export function connectorPorts(
  { node, world, shape }: ConnectorTarget,
  side: "in" | "out",
): BoundPort[] {
  return shape.geometry.ports(node).flatMap((port) =>
    port.accepts === undefined || port.accepts === "both" || port.accepts === side
      ? [
          {
            kind: "bound",
            target: node.id,
            portId: port.id,
            fallback: applyTransform(world, port.at),
          },
        ]
      : [],
  );
}

function candidates(
  end: Endpoint,
  side: "in" | "out",
  automatic: boolean,
  target: TargetLookup,
): Candidate[] {
  if (end.kind === "point") return [{ end }];
  const found = target(end.target);
  if (!found) return [{ end }];
  const { node, world, shape } = found;
  if (!automatic) {
    const port = shape.geometry.ports(node).find(({ id }) => id === end.portId);
    return [{ end: port ? { ...end, fallback: applyTransform(world, port.at) } : end }];
  }
  const ports = connectorPorts(found, side);
  if (ports.length === 0) return [{ end }];
  const bounds = shape.geometry.bounds(node);
  const centre = applyTransform(world, { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 });
  return ports.map((end) => ({
    end,
    ...(node.type.startsWith("core.")
      ? { normal: { x: end.fallback.x - centre.x, y: end.fallback.y - centre.y } }
      : {}),
  }));
}

function entersShape(normal: Point | undefined, from: Point, to: Point): boolean {
  return normal !== undefined && (to.x - from.x) * normal.x + (to.y - from.y) * normal.y < -1e-8;
}

/** Automatic core endpoints choose the shortest port pair that leaves both shapes outward.
 * A deliberate port choice keeps its existing port id. [N15, E-04]
 */
export function resolveConnectorEndpoints(
  edge: RoutedEdge,
  lookup: TargetLookup,
): readonly [Endpoint, Endpoint] {
  const core = edge.type === "core.connector" && edge.v === 1;
  const autoStart = core && edge.props["autoStart"] === true;
  const autoEnd = core && edge.props["autoEnd"] === true;
  const starts = candidates(edge.a, "out", autoStart, lookup);
  const ends = candidates(edge.b, "in", autoEnd, lookup);
  if (!autoStart && !autoEnd) return [starts[0]?.end ?? edge.a, ends[0]?.end ?? edge.b];
  let best: readonly [Endpoint, Endpoint] = [edge.a, edge.b];
  let bestCrossings = Infinity;
  let bestLength = Infinity;
  for (const start of starts) {
    for (const end of ends) {
      const a = endpointPosition(start.end);
      const b = endpointPosition(end.end);
      const path = connectorPath(a, b, edge.props["route"] === "elbow");
      const first = path.find((p) => p.x !== a.x || p.y !== a.y) ?? b;
      const last = path.findLast((p) => p.x !== b.x || p.y !== b.y) ?? a;
      const crossings =
        Number(entersShape(start.normal, a, first)) + Number(entersShape(end.normal, b, last));
      let length = 0;
      for (const [index, point] of path.entries()) {
        const next = path[index + 1];
        if (next) length += Math.hypot(next.x - point.x, next.y - point.y);
      }
      if (crossings > bestCrossings || (crossings === bestCrossings && length >= bestLength))
        continue;
      best = [start.end, end.end];
      bestCrossings = crossings;
      bestLength = length;
    }
  }
  return best;
}
