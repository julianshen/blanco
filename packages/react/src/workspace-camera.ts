import { fitCamera, type Editor } from "@blanco/editor";
import { applyTransform, pointsBounds, poseCorners, unionBounds } from "@blanco/geometry";
import { createSceneIndex } from "@blanco/konva";
import { boardElements } from "./board-dom";
import { nodeTransform } from "./phone-geometry";

function workspace(element: Element | null) {
  const board = element?.closest<HTMLElement>("[data-blanco-board]") ?? null;
  const stage = boardElements(board, "[data-blanco-stage]")[0];
  if (!stage?.clientWidth || !stage.clientHeight) return null;
  const canvas = stage.getBoundingClientRect();
  const visible = (selector: string) =>
    boardElements(board, selector)
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => item.getBoundingClientRect());
  const top = Math.max(
    0,
    ...visible(".blanco-header, [data-blanco-header-tools]").map(
      (rect) => rect.bottom - canvas.top,
    ),
  );
  const right = Math.min(
    stage.clientWidth,
    ...visible(".blanco-desktop-inspector").map((rect) => rect.left - canvas.left),
  );
  const bottom = Math.min(
    stage.clientHeight,
    ...visible(
      ".blanco-dock, .blanco-zoom-tools, .blanco-history-tools, .blanco-phone-bar, .blanco-phone-fit, .blanco-phone-selection, .blanco-phone-sheet",
    ).map((rect) => rect.top - canvas.top),
  );
  return right > 0 && bottom > top ? { stage, right, bottom, top } : null;
}

/** Reveal one object, or the board on first open. Preserve a camera that already shows its bounds. */
export function revealWorkspace(editor: Editor, element: Element | null, id?: string): void {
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
    camera.zoom,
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
