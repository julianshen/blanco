import { fitCamera, type Editor } from "@blanco/editor";
import {
  applyTransform,
  pointsBounds,
  poseCorners,
  unionBounds,
  connectorPath,
  segmentIntersectsPose,
  transformToPose,
  composeTransforms,
  poseToTransform,
  pointInPose,
} from "@blanco/geometry";
import { createSceneIndex } from "@blanco/konva";
import { boardElements } from "./board-dom";
import { nodeTransform } from "./phone-geometry";

export function workspace(
  element: Element | null,
  navigation = false,
): { stage: HTMLElement; right: number; bottom: number; top: number } | null {
  const board = element?.closest<HTMLElement>("[data-blanco-board]") ?? null;
  const stage = boardElements(board, "[data-blanco-stage]")[0];
  if (!stage?.clientWidth || !stage.clientHeight) return null;
  const canvas = stage.getBoundingClientRect();
  const visible = (selector: string) =>
    boardElements(board, selector)
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => item.getBoundingClientRect());
  const panels = navigation
    ? visible(".demo-comment-panel,.demo-activity-panel,.demo-versions-panel")
    : [];
  const phone = board?.hasAttribute("data-blanco-phone");
  const controls = navigation ? visible(".blanco-sections-focused, .blanco-search-result") : [];
  const top = Math.max(
    0,
    ...controls
      .filter((r) => r.top < canvas.top + canvas.height / 2)
      .map((r) => r.bottom - canvas.top),
    ...visible(".blanco-header, [data-blanco-header-tools]").map(
      (rect) => rect.bottom - canvas.top,
    ),
  );
  const right = Math.min(
    stage.clientWidth,
    ...panels.filter(() => !phone).map((r) => r.left - canvas.left),
    ...visible(".blanco-desktop-inspector").map((rect) => rect.left - canvas.left),
  );
  const bottom = Math.min(
    stage.clientHeight,
    ...panels.filter(() => phone).map((r) => r.top - canvas.top),
    ...controls
      .filter((r) => r.top >= canvas.top + canvas.height / 2)
      .map((r) => r.top - canvas.top),
    ...visible(
      ".blanco-dock, .blanco-zoom-tools, .blanco-history-tools, .blanco-phone-bar, .blanco-phone-fit, .blanco-phone-selection, .blanco-phone-sheet",
    ).map((rect) => rect.top - canvas.top),
  );
  return right > 0 && bottom > top ? { stage, right, bottom, top } : null;
}

/** Frame navigation in the space between visible board controls. */
export function frameWorkspace(editor: Editor, stage: HTMLElement, id: string): () => void {
  editor.execute("core.select.set", { ids: [id] }, "menu");
  stage.focus({ preventScroll: true });
  // Selection can mount or dismiss the inspector and dock. Measure their resulting layout.
  const frame = requestAnimationFrame(() => {
    const area = workspace(stage, true);
    if (!area || !editor.view().selection.includes(id)) return;
    const index = createSceneIndex((type) => editor.shape(type));
    index.update(editor.session.snapshot().scene);
    const bounds = index.get(id)?.worldBounds;
    index.dispose();
    if (!bounds) return;
    const camera = fitCamera(bounds, { width: area.right, height: area.bottom - area.top }, 1);
    editor.execute(
      "core.view.set",
      { camera: { ...camera, offsetY: camera.offsetY + area.top }, selection: [id] },
      "menu",
    );
  });
  return () => {
    cancelAnimationFrame(frame);
  };
}

/** Reveal one object, or the board on first open. Preserve a camera that already shows its bounds. */
export function revealWorkspace(
  editor: Editor,
  element: Element | null,
  id?: string,
  restored = false,
): void {
  const area = workspace(element);
  if (!area) return;
  const scene = editor.session.snapshot().scene;
  const node = id && scene.nodes.find((item) => item.id === id);
  let bounds;
  if (node) {
    const local = editor.shape(node.type)?.geometry.bounds(node) ?? {
      ...node.pose,
      x: 0,
      y: 0,
      r: 0,
    };
    const world = nodeTransform(scene.nodes, node.id);
    bounds = pointsBounds(poseCorners(local).map((point) => applyTransform(world, point)));
  } else {
    const index = createSceneIndex((type) => editor.shape(type));
    index.update(scene);
    if (restored) {
      const { zoom, offsetX, offsetY } = editor.view().camera;
      const viewport = {
        minX: -offsetX / zoom,
        maxX: (area.right - offsetX) / zoom,
        minY: (area.top - offsetY) / zoom,
        maxY: (area.bottom - offsetY) / zoom,
      };
      const pose = {
        x: viewport.minX,
        y: viewport.minY,
        w: viewport.maxX - viewport.minX,
        h: viewport.maxY - viewport.minY,
        r: 0,
      };
      const visible = index.query(viewport).some(({ id }) => {
        const item = index.get(id);
        if (!item) return false;
        if (item.kind === "edge") {
          const path = connectorPath(item.a, item.b, item.edge.props["route"] === "elbow");
          return path.some(
            (b, i) => i > 0 && segmentIntersectsPose({ a: path[i - 1] ?? b, b }, pose),
          );
        }
        const local = editor.shape(item.node.type)?.geometry.bounds(item.node) ?? {
          ...item.node.pose,
          x: 0,
          y: 0,
          r: 0,
        };
        const world = transformToPose(composeTransforms(item.world, poseToTransform(local)), local);
        if (!world.ok) return false;
        // A viewport can sit wholly inside a large node, or between the wings
        // of its rotated bounding box without intersecting the node itself.
        if (pointInPose(world.value, pose)) return true;
        const corners = poseCorners(world.value);
        return corners.some((a, i) =>
          segmentIntersectsPose({ a, b: corners[(i + 1) % corners.length] ?? a }, pose),
        );
      });
      if (visible) {
        index.dispose();
        return;
      }
    }
    const ids = id ? [id] : [...index.nodeIds(), ...index.edgeIds()];
    bounds = unionBounds(ids.flatMap((item) => index.get(item)?.worldBounds ?? []));
    index.dispose();
  }
  if (!bounds) return;
  const { camera, selection } = editor.view();
  if (
    bounds.minX * camera.zoom + camera.offsetX >= 0 &&
    bounds.maxX * camera.zoom + camera.offsetX <= area.right &&
    bounds.minY * camera.zoom + camera.offsetY >= area.top &&
    bounds.maxY * camera.zoom + camera.offsetY <= area.bottom
  )
    return;
  const fitted = fitCamera(
    bounds,
    { width: area.right, height: area.bottom - area.top },
    restored ? 1 : camera.zoom,
  );
  editor.execute(
    "core.view.set",
    {
      camera: { ...fitted, offsetY: fitted.offsetY + area.top },
      selection: [...selection],
    },
    "host",
  );
}

export function fitWorkspace(
  editor: Editor,
  element: Element | null,
  target: "board" | "selection",
): void {
  const area = workspace(element);
  if (!area) {
    editor.execute("core.view.fit", { target }, "toolbar");
    return;
  }
  const actual = { width: area.stage.clientWidth, height: area.stage.clientHeight };
  editor.setViewport({ width: area.right, height: area.bottom - area.top });
  try {
    const result = editor.execute("core.view.fit", { target }, "toolbar");
    if (result.ok && area.top) {
      const { camera, selection } = editor.view();
      editor.execute(
        "core.view.set",
        { camera: { ...camera, offsetY: camera.offsetY + area.top }, selection: [...selection] },
        "toolbar",
      );
    }
  } finally {
    editor.setViewport(actual);
  }
}
