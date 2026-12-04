import { freeInsertPose, type CommandOutcome, type Editor } from "@blanco/editor";
import { reparentPose, worldTransformOf } from "@blanco/geometry";
import type {
  Id,
  JsonValue,
  Pose,
  Problem,
  Result,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";

const FRAGMENT_FORMAT = "blanco-fragment";

interface ClipboardFragment {
  readonly format: typeof FRAGMENT_FORMAT;
  readonly version: 1;
  readonly nodes: readonly SceneNode[];
  readonly edges: readonly SceneEdge[];
}

function poseChain(nodes: readonly SceneNode[], id: Id): Pose[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const chain: Pose[] = [];
  let current = byId.get(id);
  while (current) {
    chain.unshift(current.pose);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return chain;
}

function collectSubgraph(
  scene: Scene,
  selection: readonly Id[],
): { readonly nodes: SceneNode[]; readonly edges: SceneEdge[] } {
  const chosen = new Set<Id>();
  for (const node of scene.nodes) {
    if (selection.includes(node.id)) chosen.add(node.id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of scene.nodes) {
      if (node.parentId !== null && chosen.has(node.parentId) && !chosen.has(node.id)) {
        chosen.add(node.id);
        changed = true;
      }
    }
  }
  const nodes = scene.nodes
    .filter((node) => chosen.has(node.id))
    .map((node) => {
      if (node.parentId === null || chosen.has(node.parentId)) return node;
      const world = worldTransformOf(poseChain(scene.nodes, node.id));
      const worldPose = reparentPose(world, null, { w: node.pose.w, h: node.pose.h });
      return {
        ...node,
        parentId: null,
        pose: worldPose.ok ? worldPose.value : node.pose,
      };
    });
  const edges = scene.edges.filter(
    (edge) =>
      selection.includes(edge.id) ||
      (edge.a.kind === "bound" && chosen.has(edge.a.target)) ||
      (edge.b.kind === "bound" && chosen.has(edge.b.target)),
  );
  return { nodes, edges };
}

function fragmentBounds(
  nodes: readonly SceneNode[],
  edges: readonly SceneEdge[],
): {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
} | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    if (node.parentId !== null) continue;
    minX = Math.min(minX, node.pose.x);
    minY = Math.min(minY, node.pose.y);
    maxX = Math.max(maxX, node.pose.x + node.pose.w);
    maxY = Math.max(maxY, node.pose.y + node.pose.h);
  }
  if (!Number.isFinite(minX)) {
    for (const edge of edges) {
      for (const end of [edge.a, edge.b]) {
        const pt = end.kind === "bound" ? end.fallback : end;
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      }
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

function parseClipboardFragment(raw: string): ClipboardFragment | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ClipboardFragment>;
    if (
      parsed.format === FRAGMENT_FORMAT &&
      parsed.version === 1 &&
      Array.isArray(parsed.nodes) &&
      Array.isArray(parsed.edges)
    ) {
      return parsed as ClipboardFragment;
    }
    return null;
  } catch {
    return null;
  }
}

/** Delete all currently selected nodes (and edges if no nodes are selected) in one command. */
export function deleteSelection(editor: Editor): Result<CommandOutcome> | null {
  const selection = editor.view().selection;
  if (!selection.length) return null;
  const { scene } = editor.session.snapshot();
  const nodeIds = scene.nodes.filter((n) => selection.includes(n.id)).map((n) => n.id);
  if (nodeIds.length > 0) {
    return editor.execute("core.node.delete", { ids: nodeIds }, "keyboard");
  }
  const edgeIds = scene.edges.filter((e) => selection.includes(e.id)).map((e) => e.id);
  if (edgeIds.length > 0) {
    return editor.execute("core.edge.delete", { ids: edgeIds }, "keyboard");
  }
  return null;
}

/** Serialize the current selection as a Blanco fragment and write it to the system clipboard. */
export async function copySelectionToClipboard(
  editor: Editor,
  fallbackRef: { current: string | null },
): Promise<boolean> {
  const selection = editor.view().selection;
  if (!selection.length) return false;
  const { nodes, edges } = collectSubgraph(editor.session.snapshot().scene, selection);
  if (!nodes.length && !edges.length) return false;
  const payload = JSON.stringify({
    format: FRAGMENT_FORMAT,
    version: 1,
    nodes,
    edges,
  } satisfies ClipboardFragment);
  fallbackRef.current = payload;
  try {
    await navigator.clipboard.writeText(payload);
  } catch {
    // Keep fallbackRef when clipboard write permission is unavailable.
  }
  return true;
}

/** Paste a Blanco fragment or plain-text stickies from the clipboard without covering originals. */
export async function pasteFromClipboard(
  editor: Editor,
  fallbackRef: { readonly current: string | null },
  onProblem?: (problem: Problem) => void,
): Promise<void> {
  let raw: string | null;
  try {
    raw = await navigator.clipboard.readText();
  } catch {
    raw = fallbackRef.current;
  }
  if (raw === null || raw.length === 0) return;

  const scene = editor.session.snapshot().scene;
  const activeGroup = editor.view().groupPath.at(-1) ?? null;
  const fragment = parseClipboardFragment(raw);
  if (fragment) {
    const bounds = fragmentBounds(fragment.nodes, fragment.edges);
    if (!bounds) return;
    const width = Math.max(1, bounds.maxX - bounds.minX);
    const height = Math.max(1, bounds.maxY - bounds.minY);
    const placed = freeInsertPose(scene, {
      parentId: activeGroup,
      centre: { x: bounds.minX + width / 2, y: bounds.minY + height / 2 },
      size: { w: width, h: height },
    });
    const result = editor.execute(
      "core.template.insert",
      {
        fragment: { nodes: fragment.nodes, edges: fragment.edges } as unknown as JsonValue,
        position: { x: placed.x, y: placed.y },
      },
      "keyboard",
    );
    if (!result.ok) onProblem?.(result.problem);
    return;
  }

  if (raw.trim().length > 0) {
    const view = editor.view();
    const viewport = editor.viewport() ?? { width: 0, height: 0 };
    const centre = {
      x: (viewport.width / 2 - view.camera.offsetX) / view.camera.zoom,
      y: (viewport.height / 2 - view.camera.offsetY) / view.camera.zoom,
    };
    const stickySize = editor.shape("core.sticky")?.defaults().pose ?? { w: 160, h: 160 };
    const placed = freeInsertPose(scene, {
      parentId: activeGroup,
      centre,
      size: { w: stickySize.w, h: stickySize.h },
    });
    const result = editor.execute(
      "core.paste.stickies",
      { lines: raw, position: { x: placed.x, y: placed.y } },
      "keyboard",
    );
    if (!result.ok) onProblem?.(result.problem);
  }
}
