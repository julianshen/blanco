import type { Id, Scene, SceneDefect, SceneNode } from "./scene";

/** [draft] Diagnostic shape; id identifies the object containing the defect. */
export interface SceneIssue {
  readonly defect: SceneDefect;
  readonly id: Id;
  readonly detail: string;
}

/**
 * Semantic checks after schema validation. [arch p5] Does not validate plugin types or
 * invalid-port: shape-defined ports belong to @blanco/rules.
 * [draft] Nodes and edges share an id namespace, duplicate ids produce one issue per id,
 * and nonpositive dimensions use nonfinite-coordinate because no dimension defect exists.
 * For duplicate nodes, the first occurrence defines the graph used for cycle diagnostics.
 */
export function validateScene(scene: Scene): readonly SceneIssue[] {
  const issues: SceneIssue[] = [];
  const report = (defect: SceneDefect, id: Id, detail: string): void => {
    issues.push({ defect, id, detail });
  };
  const seen = new Set<Id>(),
    duplicates = new Set<Id>();
  for (const object of [...scene.nodes, ...scene.edges]) {
    if (seen.has(object.id) && !duplicates.has(object.id)) {
      duplicates.add(object.id);
      report("duplicate-id", object.id, "Object id occurs more than once");
    }
    seen.add(object.id);
  }
  const nodes = new Map<Id, SceneNode>();
  for (const node of scene.nodes) if (!nodes.has(node.id)) nodes.set(node.id, node);
  const assets = new Set(scene.assets.map((asset) => asset.id));
  for (const node of scene.nodes) {
    if (node.parentId !== null && !nodes.has(node.parentId))
      report("unknown-reference", node.id, `Missing parent ${node.parentId}`);
    for (const id of new Set(node.assetIds))
      if (!assets.has(id)) report("unknown-reference", node.id, `Missing asset ${id}`);
    if (
      Object.values(node.pose).some((value) => !Number.isFinite(value)) ||
      node.pose.w <= 0 ||
      node.pose.h <= 0
    )
      report("nonfinite-coordinate", node.id, "Pose must be finite with positive width and height");
  }
  for (const edge of scene.edges)
    for (const name of ["a", "b"] as const) {
      const endpoint = edge[name];
      if (endpoint.kind === "bound" && !nodes.has(endpoint.target))
        report("unknown-reference", edge.id, `Missing target ${endpoint.target} at ${name}`);
      const point = endpoint.kind === "bound" ? endpoint.fallback : endpoint;
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
        report("nonfinite-coordinate", edge.id, `Nonfinite endpoint ${name}`);
    }
  const visited = new Set<Id>();
  for (const start of nodes.keys()) {
    if (visited.has(start)) continue;
    const path: Id[] = [],
      positions = new Map<Id, number>();
    let id: Id | null = start;
    while (id !== null && nodes.has(id) && !visited.has(id)) {
      const repeated = positions.get(id);
      if (repeated !== undefined) {
        for (const member of path.slice(repeated))
          report("parent-cycle", member, "Node is its own ancestor");
        break;
      }
      positions.set(id, path.length);
      path.push(id);
      id = nodes.get(id)?.parentId ?? null;
    }
    for (const member of path) visited.add(member);
  }
  return issues;
}
