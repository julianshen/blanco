import {
  copiedNodeIds,
  copiedEdges,
  freeInsertPose,
  type CommandOutcome,
  type Editor,
} from "@blanco/editor";
import { reparentPose, screenToWorld, worldTransformOf, type Bounds } from "@blanco/geometry";
import type {
  Id,
  JsonValue,
  Point,
  Pose,
  Problem,
  Result,
  Scene,
  SceneEdge,
  SceneNode,
} from "@blanco/model";
import { workspace } from "./workspace-camera";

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
  editor: Editor,
  scene: Scene,
  selection: readonly Id[],
): { readonly nodes: SceneNode[]; readonly edges: SceneEdge[] } {
  const chosen = copiedNodeIds(scene, selection);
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
  return { nodes, edges: copiedEdges(scene, chosen, selection, (type) => editor.shape(type)) };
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

/** Delete the selected nodes and edges in one command. */
export function deleteSelection(editor: Editor): Result<CommandOutcome> | null {
  const ids = [...editor.view().selection];
  return ids.length ? editor.execute("core.node.delete", { ids }, "keyboard") : null;
}

/** Serialize the current selection as a Blanco fragment and write it to the system clipboard. */
export async function copySelectionToClipboard(
  editor: Editor,
  fallbackRef: { current: string | null },
): Promise<boolean> {
  const selection = editor.view().selection;
  if (!selection.length) return false;
  const { nodes, edges } = collectSubgraph(editor, editor.session.snapshot().scene, selection);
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

export interface PastePointer {
  readonly x: number;
  readonly y: number;
}

export interface PastePlacement {
  /** Client coordinates of the last pointer position over the board, if any. */
  readonly pointer?: PastePointer | null;
  /** The board root, used to measure the view that the chrome leaves free. */
  readonly board?: Element | null;
}

function usableView(editor: Editor, board: Element | null | undefined): Bounds | null {
  const area = workspace(board ?? null);
  if (!area) return null;
  const { zoom, offsetX, offsetY } = editor.view().camera;
  return {
    minX: (0 - offsetX) / zoom,
    minY: (area.top - offsetY) / zoom,
    maxX: (area.right - offsetX) / zoom,
    maxY: (area.bottom - offsetY) / zoom,
  };
}

function pasteCentre(
  editor: Editor,
  board: Element | null | undefined,
  pointer: PastePointer | null | undefined,
  visible: Bounds | null,
): Point {
  const area = workspace(board ?? null);
  if (area && pointer) {
    const rect = area.stage.getBoundingClientRect();
    const x = pointer.x - rect.left;
    const y = pointer.y - rect.top;
    if (x >= 0 && y >= 0 && x <= rect.width && y <= rect.height) {
      const world = screenToWorld(editor.view().camera, { x, y });
      if (world.ok) return world.value;
    }
  }
  if (visible)
    return { x: (visible.minX + visible.maxX) / 2, y: (visible.minY + visible.maxY) / 2 };
  const viewport = editor.viewport() ?? { width: 0, height: 0 };
  return {
    x: (viewport.width / 2 - editor.view().camera.offsetX) / editor.view().camera.zoom,
    y: (viewport.height / 2 - editor.view().camera.offsetY) / editor.view().camera.zoom,
  };
}

/** Paste a Blanco fragment or plain-text stickies from the clipboard without covering originals. */
export async function pasteFromClipboard(
  editor: Editor,
  fallbackRef: { readonly current: string | null },
  onProblem?: (problem: Problem) => void,
  placement: PastePlacement = {},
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
  const visible = usableView(editor, placement.board);
  const at = pasteCentre(editor, placement.board, placement.pointer, visible);
  const fragment = parseClipboardFragment(raw);
  if (fragment) {
    const result = editor.execute(
      "core.template.insert",
      {
        fragment: { nodes: fragment.nodes, edges: fragment.edges } as unknown as JsonValue,
        at: { x: at.x, y: at.y },
        ...(visible
          ? {
              visible: {
                minX: visible.minX,
                minY: visible.minY,
                maxX: visible.maxX,
                maxY: visible.maxY,
              },
            }
          : {}),
      },
      "keyboard",
    );
    if (!result.ok) onProblem?.(result.problem);
    return;
  }

  if (raw.trim().length > 0) {
    const stickySize = editor.shape("core.sticky")?.defaults().pose ?? { w: 160, h: 160 };
    const placed = freeInsertPose(scene, {
      parentId: activeGroup,
      centre: at,
      size: { w: stickySize.w, h: stickySize.h },
      ...(activeGroup === null && visible ? { visible } : {}),
    });
    const result = editor.execute(
      "core.paste.stickies",
      { lines: raw, position: { x: placed.x, y: placed.y } },
      "keyboard",
    );
    if (!result.ok) onProblem?.(result.problem);
  }
}
