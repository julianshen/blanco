import type { Id, Op, Scene } from "@blanco/model";

/** Children precede parents, with each id once. [arch p5]
 * [draft] Unknown requested ids are ignored; visited ids terminate invalid cyclic inputs.
 */
export function removalOps(scene: Scene, ids: readonly Id[]): readonly Op[] {
  const nodes = new Set(scene.nodes.map((n) => n.id));
  const children = new Map<Id, Id[]>();
  for (const n of scene.nodes)
    if (n.parentId !== null) {
      const list = children.get(n.parentId) ?? [];
      list.push(n.id);
      children.set(n.parentId, list);
    }
  const seen = new Set<Id>(),
    ops: Op[] = [];
  for (const id of ids) {
    const stack = [{ id, finish: false }];
    while (stack.length) {
      const entry = stack.pop();
      if (!entry || !nodes.has(entry.id)) continue;
      if (entry.finish) {
        ops.push({ op: "node.remove", id: entry.id });
        continue;
      }
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      stack.push({ id: entry.id, finish: true });
      for (const child of [...(children.get(entry.id) ?? [])].reverse())
        stack.push({ id: child, finish: false });
    }
  }
  return ops;
}
