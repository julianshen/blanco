import { useLayoutEffect, type RefObject } from "react";
import { freePlace, observePlacement } from "./floating-placement";
import { size, type as typography } from "@blanco/theme";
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
  const panels = navigation ? visible('[data-blanco-occupied="panel"]') : [];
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
      ".blanco-dock, .blanco-zoom-tools,.blanco-minimap, .blanco-history-tools, .blanco-phone-bar, .blanco-phone-fit, .blanco-phone-selection, .blanco-phone-sheet",
    ).map((rect) => rect.top - canvas.top),
  );
  return right > 0 && bottom > top ? { stage, right, bottom, top } : null;
}

/** Pan only when a panel's newly occupied bounds cover the current selection. */
export function usePanelReveal(editor: Editor, root: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const board = root.current;
    if (!board?.clientWidth) return;
    let previous = "";
    const captured = new Set<number>();
    let afterRelease = 0;
    const measure = () => {
      // Camera coordinates must stay stable from pointer down through the committed gesture.
      if (captured.size) return;
      const stage = boardElements(board, "[data-blanco-stage]")[0];
      if (!stage || board.hasAttribute("data-blanco-phone")) return;
      const panels = boardElements(
        board,
        ".blanco-desktop-inspector,.blanco-sections-panel,.blanco-search-panel,[data-blanco-occupied]",
      )
        .map((i) => i.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      const signature = panels.map((r) => [r.x, r.y, r.width, r.height].join(",")).join("|");
      if (signature === previous) return;
      previous = signature;
      const { camera, selection } = editor.view();
      if (!panels.length || !selection.length) return;
      const index = createSceneIndex((type) => editor.shape(type));
      index.update(editor.session.snapshot().scene);
      const bounds = unionBounds(selection.flatMap((id) => index.get(id)?.worldBounds ?? []));
      index.dispose();
      if (!bounds) return;
      const v = stage.getBoundingClientRect();
      const active = {
        x: v.x + bounds.minX * camera.zoom + camera.offsetX,
        y: v.y + bounds.minY * camera.zoom + camera.offsetY,
        width: (bounds.maxX - bounds.minX) * camera.zoom,
        height: (bounds.maxY - bounds.minY) * camera.zoom,
      };
      if (
        !panels.some(
          (p) =>
            p.left < active.x + active.width &&
            p.right > active.x &&
            p.top < active.y + active.height &&
            p.bottom > active.y,
        )
      )
        return;
      const walls = boardElements(
        board,
        ".blanco-header-identity,.blanco-header-actions,.blanco-history-tools,.blanco-zoom-tools,.blanco-minimap,.blanco-dock",
      )
        .map((i) => i.getBoundingClientRect())
        .filter((r) => r.width && r.height);
      const result = freePlace(v, active, [...panels, ...walls]);
      if (result)
        editor.execute(
          "core.view.set",
          {
            camera: {
              ...camera,
              offsetX: camera.offsetX + result.x - active.x,
              offsetY: camera.offsetY + result.y - active.y,
            },
            selection: [...selection],
          },
          "host",
        );
    };
    const begin = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-blanco-stage]")?.closest("[data-blanco-board]") === board
      )
        captured.add(event.pointerId);
    };
    const finish = (event: PointerEvent) => {
      if (!captured.delete(event.pointerId) || captured.size) return;
      cancelAnimationFrame(afterRelease);
      afterRelease = requestAnimationFrame(measure);
    };
    const releaseAll = () => {
      captured.clear();
      cancelAnimationFrame(afterRelease);
      afterRelease = requestAnimationFrame(measure);
    };
    board.addEventListener("pointerdown", begin, true);
    window.addEventListener("pointerup", finish, true);
    window.addEventListener("pointercancel", finish, true);
    window.addEventListener("blur", releaseAll);
    const disconnect = observePlacement(board, board, measure);
    return () => {
      cancelAnimationFrame(afterRelease);
      disconnect();
      board.removeEventListener("pointerdown", begin, true);
      window.removeEventListener("pointerup", finish, true);
      window.removeEventListener("pointercancel", finish, true);
      window.removeEventListener("blur", releaseAll);
    };
  }, [root, editor]);
}

/** Frame navigation in the space between visible board controls. */
export function frameWorkspace(
  editor: Editor,
  stage: HTMLElement,
  id: string,
  onFramed?: () => void,
): () => void {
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
    onFramed?.();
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

/** Minimum pan in screen pixels. An oversized object keeps its leading edge visible. */
export function revealAxis(start: number, end: number, min: number, max: number): number {
  const room = max - min - (end - start);
  if (room <= 0) return min - start;
  const pad = Math.min(16, room / 2);
  if (start < min + pad) return min + pad - start;
  if (end > max - pad) return max - pad - end;
  return 0;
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
  const screenLeft = bounds.minX * camera.zoom + camera.offsetX;
  const screenRight = bounds.maxX * camera.zoom + camera.offsetX;
  const screenTop = bounds.minY * camera.zoom + camera.offsetY;
  const screenBottom = bounds.maxY * camera.zoom + camera.offsetY;
  if (
    screenLeft >= 0 &&
    screenRight <= area.right &&
    screenTop >= area.top &&
    screenBottom <= area.bottom
  )
    return;
  if (id) {
    const offsetX = camera.offsetX + revealAxis(screenLeft, screenRight, 0, area.right);
    const offsetY = camera.offsetY + revealAxis(screenTop, screenBottom, area.top, area.bottom);
    editor.execute(
      "core.view.set",
      { camera: { zoom: camera.zoom, offsetX, offsetY }, selection: [...selection] },
      "menu",
    );
    return;
  }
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

export const sectionTitleRise =
  size["frame.titleGap"] + typography.frameTitle.size * typography.frameTitle.lineHeight;

export function fitWorkspace(
  editor: Editor,
  element: Element | null,
  target: "board" | "selection",
  source: "toolbar" | "touch" = "toolbar",
): ReturnType<Editor["execute"]> {
  const area = workspace(element);
  if (!area) return editor.execute("core.view.fit", { target }, source);
  const actual = { width: area.stage.clientWidth, height: area.stage.clientHeight };
  const selected = new Set(editor.view().selection);
  const hasTitle = editor.session
    .snapshot()
    .scene.nodes.some(
      (node) => node.type === "core.section" && (target === "board" || selected.has(node.id)),
    );
  const bar = area.stage
    .closest("[data-blanco-board]")
    ?.querySelector("[data-blanco-selection-bar]");
  const top =
    area.top + (hasTitle ? sectionTitleRise : 0) + (bar?.getBoundingClientRect().height ?? 0);
  editor.setViewport({ width: area.right, height: Math.max(1, area.bottom - top) }, "temporary");
  try {
    const result = editor.execute("core.view.fit", { target }, source);
    if (result.ok && top) {
      const { camera, selection } = editor.view();
      return editor.execute(
        "core.view.set",
        { camera: { ...camera, offsetY: camera.offsetY + top }, selection: [...selection] },
        source,
      );
    }
    return result;
  } finally {
    editor.setViewport(actual);
  }
}
