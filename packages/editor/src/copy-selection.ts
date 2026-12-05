import type { Endpoint, Scene, SceneEdge } from "@blanco/model";
import type { CommandContext } from "./contracts";
import { resolveConnectorEndpoints } from "./connector-routing";
import { world } from "./object-command-data";

/** R-30: descendants travel with their parent, internal edges with the copied nodes. */
export function copiedNodeIds(scene: Scene, ids: readonly string[]): Set<string> {
  const chosen = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of scene.nodes) {
      if (n.parentId !== null && chosen.has(n.parentId) && !chosen.has(n.id)) {
        chosen.add(n.id);
        changed = true;
      }
    }
  }
  return chosen;
}

/** Freeze outside ends at their rendered ports while the original targets still exist. */
export function copiedEdges(
  scene: Scene,
  chosen: ReadonlySet<string>,
  selection: readonly string[],
  shapeFor: CommandContext["shape"],
): SceneEdge[] {
  const internal = (end: Endpoint): boolean => end.kind === "bound" && chosen.has(end.target);
  const detach = (end: Endpoint): Endpoint =>
    end.kind === "bound" && !internal(end) ? { kind: "point", ...end.fallback } : end;
  const selected = new Set(selection);
  return scene.edges
    .filter((edge) => selected.has(edge.id) || (internal(edge.a) && internal(edge.b)))
    .map((edge) => {
      const [a, b] = resolveConnectorEndpoints(edge, (id) => {
        const node = scene.nodes.find((n) => n.id === id);
        const shape = node && shapeFor(node.type);
        return node && shape?.v === node.v ? { node, shape, world: world(scene, id) } : undefined;
      });
      return { ...edge, a: detach(a), b: detach(b) };
    });
}
