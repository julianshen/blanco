import Konva from "konva";
import {
  endpointPosition,
  lockedNode,
  resolveConnectorEndpoints,
  transformHandles,
  type Camera,
  visibleHandleIds,
  type Editor,
  type ToolPointer,
  type TransformMetrics,
} from "@blanco/editor";
import {
  applyTransform,
  clientToWorld,
  connectorPath,
  invertTransform,
  poseCorners,
} from "@blanco/geometry";
import {
  sectionDisplayTitle,
  type Id,
  type Point,
  type Scene,
  type SceneNode,
} from "@blanco/model";
import { color, font, motion, size, type as typography } from "@blanco/theme";
import { createRenderCache } from "./render-cache";
import type { DetailLevel, RenderModel } from "./render-plan";
import { hitTest } from "./hit-test";
import { nodePaint, edgePaint, paintItemToPaint } from "./painters";
import type { Paint } from "./painters";
import { createFrameLoop } from "./frame-loop";
import { drawPresence, type StagePresence } from "./presence-overlay";
import { mountGridLayer } from "./grid-layer";
import { connectorEndpointDrag } from "./connector-endpoint-drag";

import { createPanSurface } from "./scroll-layer";
import { wheelNavigation } from "./wheel-navigation";

/** [draft] Optional per-frame instrumentation; no scene mutation or Konva objects are exposed. */
/** Handle metrics for the transform overlay; same values the host's transform tool uses. */
export const handleMetrics: TransformMetrics = {
  handle: size["selection.handle"],
  mouseHit: size["selection.handleHit"] / 2,
  touchHit: size["selection.handleHitTouch"],
  rotateGap: size["handle.rotateGap"],
};

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  typeof (window as { matchMedia?: unknown }).matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Evaluates `motion["easing.standard"]` (`cubic-bezier(0.2, 0, 0, 1)`) at progress `t` in [0, 1]. */
const easeStandard = (t: number): number => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) * 0.5;
    const inv = 1 - mid;
    const x = 3 * inv * inv * mid * 0.2 + mid * mid * mid;
    if (x < t) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) * 0.5;
  const inv = 1 - u;
  return 3 * inv * u * u + u * u * u;
};

export interface StageOptions {
  /** The host's custom Select tool can focus connectors without implementing node drag for them. */
  readonly connectorSelectTool?: string;
  readonly connectorHandlesEnabled?: () => boolean;
  readonly onFrame?: () => void;
  /** Fires once per rebuild of the scene-derived index, order and transforms. [TASK-41] */
  readonly onIndexBuild?: () => void;
  readonly presence?: StagePresence;
  /** Screen pixels covered by host chrome at the top of the stage; applies to presence labels only. */
  readonly presenceTopInset?: () => number;
  readonly onViewport?: (size: { readonly width: number; readonly height: number }) => void;
  readonly onProblem?: (nodeId: string, error: unknown) => void;
  readonly creatorName?: (memberId: string) => string | undefined;
  /** Original text used for sticky layout when the host masks the active editor label. */
  readonly stickyBodyForLayout?: (nodeId: string) => string | undefined;
}
const readPaintedCamera = Symbol("painted camera");
type StageContainer = HTMLElement & { [readPaintedCamera]?: (() => Camera) | undefined };

/** Read the displayed camera of this mounted stage, including frames during Fit. [draft] */
export function paintedCamera(container: StageContainer | null): Camera | undefined {
  const read = container?.[readPaintedCamera];
  return read?.();
}

export interface StageBinding {
  dispose(): void;
}
function appendPaint(
  parent: Konva.Group | Konva.Layer,
  descriptions: readonly Paint[],
  tile: (fill: string, hatch: NonNullable<Paint["hatch"]>) => HTMLImageElement | undefined,
): void {
  for (const { kind, attrs, hatch } of descriptions) {
    const pattern =
      hatch && typeof attrs["fill"] === "string" ? tile(attrs["fill"], hatch) : undefined;
    const config = {
      ...attrs,
      listening: false,
      ...(pattern ? { fillPatternImage: pattern, fillPriority: "pattern" } : {}),
    };
    switch (kind) {
      case "Rect":
        parent.add(new Konva.Rect(config));
        break;
      case "Ellipse":
        parent.add(new Konva.Ellipse(config));
        break;
      case "Line":
        parent.add(new Konva.Line(config));
        break;
      case "Arrow":
        parent.add(new Konva.Arrow(config));
        break;
      case "Text":
        parent.add(new Konva.Text(config));
        break;
    }
  }
}
/** Viewport canvas, DOM input routing, and separate transient overlay. [arch p4,p7; draft] */
export function createStage(
  container: HTMLElement,
  editor: Editor,
  options: StageOptions = {},
): StageBinding {
  const hatchTiles = new Map<string, HTMLImageElement>();
  const paint = (parent: Konva.Group | Konva.Layer, descriptions: readonly Paint[]) => {
    appendPaint(parent, descriptions, (fill, hatch) => {
      const key = `${fill}:${hatch.line}:${String(hatch.size)}`;
      const previous = hatchTiles.get(key);
      if (previous) return previous.naturalWidth > 0 ? previous : undefined;
      const image = container.ownerDocument.createElement("img");
      image.onload = () => {
        assetGen += 1;
        requestDraw();
      };
      const unit = String(hatch.size);
      const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="${unit}" height="${unit}"><rect width="${unit}" height="${unit}" fill="${fill}"/><path d="M -${unit} ${unit} L 0 0 M 0 ${unit} L ${unit} 0 M ${unit} ${unit} L ${String(2 * hatch.size)} 0" fill="none" stroke="${hatch.line}"/></svg>`;
      hatchTiles.set(key, image);
      image.src = `data:image/svg+xml,${encodeURIComponent(tile)}`;
      return undefined;
    });
  };
  let disposed = false,
    activePointer: number | undefined,
    draggingEndpoint = false,
    endpointCancelled = false,
    pendingMove: ToolPointer | null = null,
    lastPointer: ToolPointer | null = null;
  let viewport = {
    width: Math.max(1, container.clientWidth),
    height: Math.max(1, container.clientHeight),
  };
  const oldTouchAction = container.style.touchAction;
  container.style.touchAction = "none";
  const mount = container.ownerDocument.createElement("div");
  mount.style.position = "relative";
  mount.style.overflow = "hidden";
  container.append(mount);
  const stage = new Konva.Stage({
    container: mount,
    width: viewport.width,
    height: viewport.height,
    listening: false,
  });
  const grid = mountGridLayer(mount);
  grid.update(editor.view());
  let requestDrawImpl: () => void = () => undefined;
  const requestDraw = (): void => {
    requestDrawImpl();
  };
  const isDisposed = (): boolean => disposed;
  // Route Konva's automatic invalidations through this mount's scheduler, without changing
  // Konva.autoDrawEnabled (a global shared by other stages).
  class ScheduledLayer extends Konva.Layer {
    override batchDraw(): this {
      requestDraw();
      return this;
    }
  }
  const shapes = new ScheduledLayer({ listening: false }),
    overlay = new ScheduledLayer({ listening: false });
  stage.add(shapes, overlay);
  const panSurface = createPanSurface(shapes);
  let zoomPreview = false;
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  // Presence has its own invalidation path. Konva must not schedule scene painting for its nodes.
  class PresenceLayer extends Konva.Layer {
    override batchDraw(): this {
      return this;
    }
  }
  const presence = options.presence && {
    source: options.presence,
    layer: new PresenceLayer({ name: "presence", listening: false }),
  };
  if (presence) stage.add(presence.layer);
  const lookup = (type: string): ReturnType<Editor["shape"]> => editor.shape(type);
  const renderCache = createRenderCache({
    lookup,
    painter: (type) => editor.painter(type),
    ...(options.onIndexBuild ? { onBuild: options.onIndexBuild } : {}),
  });
  const index = renderCache.index;
  const detachGuides = editor.registerGuideIndex((area) =>
    index.query(area).flatMap((item) => {
      const rec = index.get(item.id);
      return rec?.kind === "node"
        ? [{ ...rec.worldBounds, id: item.id, parentId: rec.node.parentId }]
        : [];
    }),
  );
  const endpointDrag = connectorEndpointDrag(editor, index);
  let lastViewCamera: Camera | null = null;
  let displayCamera: Camera = editor.view().camera;
  let cameraAnim: { from: Camera; to: Camera; start: number; duration: number } | null = null;
  let cameraFrameId: number | undefined;
  let instantCamera = false;
  const redrawPresence = (): void => {
    if (!disposed && presence)
      drawPresence(
        presence.layer,
        presence.source.read(),
        index,
        displayCamera,
        options.presenceTopInset ? { ...viewport, topInset: options.presenceTopInset() } : viewport,
      );
  };
  const presenceFrames = createFrameLoop(redrawPresence);
  const stopPresence = presence?.source.subscribe(() => {
    presenceFrames.request();
  });
  type CachedAsset =
    | { readonly status: "loading" }
    | { readonly status: "missing"; readonly seq: number }
    | {
        readonly status: "ready";
        readonly image: ImageBitmap | HTMLImageElement;
        readonly url?: string;
      };
  const assetCache = new Map<string, CachedAsset>();
  const reportedPainters = new Set<string>();
  const pendingDecodes = new Set<() => void>();
  const decodeBlob = async (
    blob: Blob,
  ): Promise<{ readonly image: ImageBitmap | HTMLImageElement; readonly url?: string }> => {
    if (typeof createImageBitmap === "function") {
      return { image: await createImageBitmap(blob) };
    }
    const img = new Image();
    const url = URL.createObjectURL(blob);
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error): void => {
        if (!pendingDecodes.delete(cancel)) return;
        img.onload = null;
        img.onerror = null;
        if (error) {
          URL.revokeObjectURL(url);
          reject(error);
        } else resolve();
      };
      const cancel = (): void => {
        finish(new Error("Image decoding cancelled"));
      };
      pendingDecodes.add(cancel);
      img.onload = () => {
        finish();
      };
      img.onerror = () => {
        finish(new Error("Image decode failed"));
      };
      try {
        img.src = url;
      } catch (error) {
        finish(error instanceof Error ? error : new Error("Image decode failed"));
      }
    });
    return { image: img, url };
  };
  const hasAssets = editor.session.capabilities.includes("assets");
  const shouldRetry = (assetId: string, entry: CachedAsset, seq: number): boolean =>
    entry.status === "missing" &&
    entry.seq !== seq &&
    hasAssets &&
    editor.session.assets.status(assetId) === "ready";
  let assetGen = 0;
  let regGen = 0;
  let fontGen = 0;
  const sameSet = (a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean => {
    if (a.size !== b.size) return false;
    for (const id of a) if (!b.has(id)) return false;
    return true;
  };
  interface ShapesState {
    readonly scene: Scene;
    readonly seq: number;
    readonly camera: Camera;
    readonly viewport: { readonly width: number; readonly height: number };
    readonly editing: ReadonlySet<Id>;
    readonly captured: ReadonlySet<Id>;
    readonly fadedInk: ReadonlySet<Id>;
    readonly previewInScene: ReadonlySet<Id>;
    readonly endpointId: Id | undefined;
    readonly focusBodyId: Id | undefined;
    readonly focusBodyText: string | undefined;
    readonly hoveredFrameId: Id | undefined;
    readonly selectedFrameIds: ReadonlySet<Id>;
    readonly creatorKey: string;
    readonly assetGen: number;
    readonly regGen: number;
    readonly fontGen: number;
  }
  interface PaintedItem {
    readonly group: Konva.Group;
    readonly failed: boolean;
    readonly detail: DetailLevel;
    readonly title: Konva.Text | undefined;
    readonly creator: string | undefined;
  }
  const painted = new Map<Id, PaintedItem>();
  let lastShapes: ShapesState | null = null;
  const ensureAsset = (assetId: string): CachedAsset => {
    const seq = editor.session.snapshot().seq;
    const cached = assetCache.get(assetId);
    if (cached && !shouldRetry(assetId, cached, seq)) return cached;
    if (!hasAssets) {
      const missing: CachedAsset = { status: "missing", seq };
      assetCache.set(assetId, missing);
      return missing;
    }
    const loading: CachedAsset = { status: "loading" };
    assetCache.set(assetId, loading);
    void editor.session.assets
      .read(assetId, "preview")
      .then(async (res) => {
        if (isDisposed()) return;
        if (!res.ok) {
          assetCache.set(assetId, { status: "missing", seq });
          assetGen += 1;
          requestDraw();
          return;
        }
        const decoded = await decodeBlob(res.value);
        if (isDisposed()) {
          if ("close" in decoded.image && typeof decoded.image.close === "function") {
            decoded.image.close();
          }
          if (decoded.url) URL.revokeObjectURL(decoded.url);
          return;
        }
        assetCache.set(assetId, { status: "ready", ...decoded });
        assetGen += 1;
        requestDraw();
      })
      .catch(() => {
        if (!isDisposed()) {
          assetCache.set(assetId, { status: "missing", seq });
          assetGen += 1;
          requestDraw();
        }
      });
    return loading;
  };
  const updateIndex = (): RenderModel => {
    const snapshot = editor.session.snapshot();
    const active = editor.preview();
    const preview = active?.connector ? null : active;
    const focus = editor.view().focus;
    if (!focus || !("nodeId" in focus) || focus.field !== "body" || focus.partId !== undefined)
      return renderCache.prepare(snapshot.scene, snapshot.seq, preview);
    const id = focus.nodeId;
    const sticky = snapshot.scene.nodes.find(
      (node) => node.id === id && node.type === "core.sticky",
    );
    const body = sticky && options.stickyBodyForLayout?.(id);
    if (body === undefined) return renderCache.prepare(snapshot.scene, snapshot.seq, preview);
    const forLayout = (node: SceneNode): SceneNode =>
      node.id === id ? { ...node, texts: { ...node.texts, body } } : node;
    return renderCache.prepare(
      { ...snapshot.scene, nodes: snapshot.scene.nodes.map(forLayout) },
      snapshot.seq,
      preview && { ...preview, nodes: preview.nodes.map(forLayout) },
    );
  };
  const draw = (): void => {
    if (disposed) return;
    if (pendingMove) {
      const pointer = pendingMove;
      pendingMove = null;
      if (draggingEndpoint) {
        if (!endpointCancelled) endpointDrag.move(pointer);
      } else editor.pointer("move", pointer);
    }
    const view = editor.view();
    if (
      view.camera.zoom !== lastViewCamera?.zoom ||
      view.camera.offsetX !== lastViewCamera.offsetX ||
      view.camera.offsetY !== lastViewCamera.offsetY
    ) {
      const instant =
        lastViewCamera === null ||
        instantCamera ||
        activePointer !== undefined ||
        prefersReducedMotion();
      instantCamera = false;
      lastViewCamera = view.camera;
      if (instant) {
        cameraAnim = null;
        displayCamera = view.camera;
      } else {
        cameraAnim = {
          from: displayCamera,
          to: view.camera,
          start: performance.now(),
          duration: motion.camera,
        };
      }
    }
    if (cameraAnim) {
      const elapsed = performance.now() - cameraAnim.start;
      const t = cameraAnim.duration <= 0 ? 1 : Math.min(1, elapsed / cameraAnim.duration);
      const eased = t >= 1 ? 1 : easeStandard(t);
      displayCamera = {
        zoom: cameraAnim.from.zoom + (cameraAnim.to.zoom - cameraAnim.from.zoom) * eased,
        offsetX:
          cameraAnim.from.offsetX + (cameraAnim.to.offsetX - cameraAnim.from.offsetX) * eased,
        offsetY:
          cameraAnim.from.offsetY + (cameraAnim.to.offsetY - cameraAnim.from.offsetY) * eased,
      };
      if (t >= 1) {
        cameraAnim = null;
      } else {
        cameraFrameId ??= requestAnimationFrame(() => {
          cameraFrameId = undefined;
          if (!disposed) frames.request();
        });
      }
      redrawPresence();
    }
    grid.update({ ...view, camera: displayCamera });
    const model = updateIndex();
    const preview = model.preview;
    const connector = editor.preview()?.connector;
    const endpointPreview = endpointDrag.preview();
    const captured = new Set(activePointer === undefined ? [] : view.selection);
    const editing = new Set(
      view.focus ? ("nodeId" in view.focus ? [view.focus.nodeId] : [view.focus.edgeId]) : [],
    );
    const plan = renderCache.plan({
      camera: displayCamera,
      viewport,
      editing,
      captured,
      lookup,
    });
    const previewIds = new Set([...model.previewDirtyNodes, ...model.previewEdgeIds]);
    if (model.previewDirtyNodes.size > 0) {
      for (const item of plan) {
        if (item.kind !== "edge") continue;
        const edge = model.edgesById.get(item.id);
        if (
          edge &&
          ((edge.a.kind === "bound" && model.previewDirtyNodes.has(edge.a.target)) ||
            (edge.b.kind === "bound" && model.previewDirtyNodes.has(edge.b.target)))
        ) {
          previewIds.add(edge.id);
        }
      }
    }
    const previewInScene = new Set<Id>();
    for (const id of previewIds) {
      if (index.get(id)) previewInScene.add(id);
    }
    const snap = editor.session.snapshot();
    const focus = view.focus;
    const focusBodyId =
      focus !== null && "nodeId" in focus && focus.field === "body" && focus.partId === undefined
        ? focus.nodeId
        : undefined;
    const focusBodyText =
      focusBodyId !== undefined ? options.stickyBodyForLayout?.(focusBodyId) : undefined;
    let creatorKey = "";
    if (options.creatorName) {
      const seen = new Set<string>();
      for (const item of plan) {
        if (previewIds.has(item.id)) continue;
        const rec = index.get(item.id);
        if (rec?.kind !== "node" || !rec.node.createdBy || seen.has(rec.node.createdBy)) continue;
        seen.add(rec.node.createdBy);
        creatorKey += `${rec.node.createdBy}=${options.creatorName(rec.node.createdBy) ?? ""};`;
      }
    }
    const mouse = lastPointer?.pointerType === "mouse" ? lastPointer : null;
    let hovered = mouse?.targets[0];
    if (mouse && !hovered) {
      // The empty frame interior is transparent to selection but still responds to hover.
      for (let i = plan.length - 1; i >= 0; i--) {
        const item = plan[i];
        const frame = item && model.nodesById.get(item.id);
        if (!item || frame?.type !== "core.section") continue;
        const inverse = invertTransform(item.world);
        if (!inverse.ok) continue;
        const p = applyTransform(inverse.value, mouse.world);
        if (p.x >= 0 && p.x <= frame.pose.w && p.y >= 0 && p.y <= frame.pose.h) {
          hovered = item.id;
          break;
        }
      }
    }
    const hoveredFrameId =
      hovered !== undefined && model.nodesById.get(hovered)?.type === "core.section"
        ? hovered
        : undefined;
    const selectedFrameIds = new Set<Id>();
    for (const id of view.selection) {
      if (model.nodesById.get(id)?.type === "core.section") selectedFrameIds.add(id);
    }
    const nextShapes: ShapesState = {
      scene: snap.scene,
      seq: snap.seq,
      camera: displayCamera,
      viewport,
      editing,
      captured,
      fadedInk: new Set(preview?.fadedInk),
      previewInScene,
      endpointId: endpointPreview?.edge.id,
      focusBodyId,
      focusBodyText,
      hoveredFrameId,
      selectedFrameIds,
      creatorKey,
      assetGen,
      regGen,
      fontGen,
    };
    const reusable =
      lastShapes !== null &&
      lastShapes.scene === nextShapes.scene &&
      lastShapes.seq === nextShapes.seq &&
      lastShapes.endpointId === nextShapes.endpointId &&
      lastShapes.focusBodyId === nextShapes.focusBodyId &&
      lastShapes.focusBodyText === nextShapes.focusBodyText &&
      sameSet(lastShapes.selectedFrameIds, nextShapes.selectedFrameIds) &&
      lastShapes.assetGen === nextShapes.assetGen &&
      lastShapes.regGen === nextShapes.regGen &&
      lastShapes.fontGen === nextShapes.fontGen &&
      sameSet(lastShapes.fadedInk, nextShapes.fadedInk) &&
      sameSet(lastShapes.editing, nextShapes.editing) &&
      sameSet(lastShapes.captured, nextShapes.captured) &&
      sameSet(lastShapes.previewInScene, nextShapes.previewInScene);
    const previousShapes = lastShapes;
    const shapesClean =
      lastShapes !== null &&
      reusable &&
      lastShapes.hoveredFrameId === nextShapes.hoveredFrameId &&
      lastShapes.creatorKey === nextShapes.creatorKey &&
      lastShapes.camera.zoom === nextShapes.camera.zoom &&
      lastShapes.camera.offsetX === nextShapes.camera.offsetX &&
      lastShapes.camera.offsetY === nextShapes.camera.offsetY &&
      lastShapes.viewport.width === nextShapes.viewport.width &&
      lastShapes.viewport.height === nextShapes.viewport.height;
    const previousZoom = lastShapes?.camera.zoom;
    lastShapes = nextShapes;
    let paintChanged = false;
    if (!reusable) {
      shapes.destroyChildren();
      painted.clear();
    } else if (!shapesClean) {
      const visible = new Set(plan.map((item) => item.id));
      for (const [id, entry] of painted) {
        if (!visible.has(id)) {
          paintChanged = true;
          entry.group.destroy();
          painted.delete(id);
        }
      }
    }
    let rank = 0;
    overlay.destroyChildren();
    const camera = {
      x: displayCamera.offsetX,
      y: displayCamera.offsetY,
      scaleX: displayCamera.zoom,
      scaleY: displayCamera.zoom,
    };
    if (!shapesClean) shapes.setAttrs(camera);
    overlay.setAttrs(camera);
    const paintFailures: { readonly id: string; readonly error: unknown }[] = [];
    for (const item of plan) {
      const isPreview = previewIds.has(item.id);
      if (shapesClean && !isPreview) continue;
      const record = index.get(item.id);
      const node =
        record?.kind === "node"
          ? record.node
          : item.kind === "node" && isPreview
            ? model.nodesById.get(item.id)
            : undefined;
      const layer = isPreview ? overlay : shapes;
      const creator = node?.createdBy ? options.creatorName?.(node.createdBy) : undefined;
      const entry = !isPreview ? painted.get(item.id) : undefined;
      if (entry?.detail === item.detail && !entry.failed && entry.creator === creator) {
        if (entry.title && node) {
          if (previousZoom !== displayCamera.zoom) {
            const zoom = displayCamera.zoom;
            entry.title.setAttrs({
              y: -(size["frame.titleGap"] + entry.title.height()) / zoom,
              width: Math.max(1, node.pose.w * zoom),
              scaleX: 1 / zoom,
              scaleY: 1 / zoom,
            });
          }
          entry.title.fill(
            selectedFrameIds.has(node.id)
              ? color["action.primary"]
              : hoveredFrameId === node.id
                ? color["text.primary"]
                : color["text.secondary"],
          );
        }
        if (entry.group.zIndex() !== rank) entry.group.zIndex(rank);
        rank++;
        continue;
      }
      entry?.group.destroy();
      const attach = (group: Konva.Group, title?: Konva.Text, failed = false): void => {
        layer.add(group);
        if (isPreview) return;
        paintChanged = true;
        painted.set(item.id, { group, detail: item.detail, title, creator, failed });
        if (group.zIndex() !== rank) group.zIndex(rank);
        rank++;
      };
      if (node) {
        const [a, b, , , x, y] = item.world;
        const group = new Konva.Group({
          opacity: nextShapes.fadedInk.has(item.id) ? size["eraser.previewOpacity"] : 1,
          x,
          y,
          rotation: (Math.atan2(b, a) * 180) / Math.PI,
          listening: false,
        });
        let failed = false;
        const detail = item.detail;
        const customPainter = detail !== "placeholder" ? editor.painter(node.type) : undefined;
        if (customPainter && detail !== "placeholder") {
          try {
            const items = customPainter(node, detail);
            for (const paintItem of items) {
              if (paintItem.kind === "image") {
                const entry = ensureAsset(paintItem.assetId);
                if (entry.status === "ready") {
                  group.add(
                    new Konva.Image({
                      image: entry.image,
                      x: paintItem.x,
                      y: paintItem.y,
                      width: paintItem.w,
                      height: paintItem.h,
                      listening: false,
                    }),
                  );
                } else {
                  paint(group, [
                    paintItemToPaint({
                      kind: "rect",
                      x: paintItem.x,
                      y: paintItem.y,
                      w: paintItem.w,
                      h: paintItem.h,
                      fill: "surface.sunken",
                      stroke: "border.strong",
                    }),
                  ]);
                }
              } else {
                paint(group, [paintItemToPaint(paintItem)]);
              }
            }
          } catch (error) {
            failed = true;
            group.destroyChildren();
            paint(group, nodePaint(node, "placeholder"));
            if (!reportedPainters.has(node.id)) {
              reportedPainters.add(node.id);
              paintFailures.push({ id: node.id, error });
            }
          }
        } else if (node.type === "core.image" && item.detail !== "placeholder") {
          const assetId =
            typeof node.props["assetId"] === "string" ? node.props["assetId"] : node.assetIds[0];
          const entry = assetId ? ensureAsset(assetId) : undefined;
          if (entry?.status === "ready") {
            group.add(
              new Konva.Image({
                image: entry.image,
                width: node.pose.w,
                height: node.pose.h,
                listening: false,
              }),
            );
          } else {
            paint(group, nodePaint(node, "placeholder"));
          }
        } else {
          const focus = view.focus;
          const editingBody =
            focus !== null &&
            "nodeId" in focus &&
            focus.nodeId === node.id &&
            focus.field === "body" &&
            focus.partId === undefined;
          paint(group, nodePaint(node, item.detail, creator, editingBody));
        }
        let title: Konva.Text | undefined;
        if (node.type === "core.section") {
          const zoom = displayCamera.zoom;
          const style = typography.frameTitle;
          const height = style.size * style.lineHeight;
          const hover = hovered === node.id;
          title = new Konva.Text({
            y: -(size["frame.titleGap"] + height) / zoom,
            width: Math.max(1, node.pose.w * zoom),
            height,
            scaleX: 1 / zoom,
            scaleY: 1 / zoom,
            text: sectionDisplayTitle(node.texts["title"]),
            fontSize: style.size,
            fontFamily: font.ui,
            fontStyle: String(style.weight),
            lineHeight: style.lineHeight,
            fill: view.selection.includes(node.id)
              ? color["action.primary"]
              : hover
                ? color["text.primary"]
                : color["text.secondary"],
            wrap: "none",
            ellipsis: true,
            listening: false,
          });
          group.add(title);
        }
        attach(group, title, failed);
      } else if (item.kind === "edge") {
        const edge =
          record?.kind === "edge"
            ? record.edge
            : isPreview
              ? model.edgesById.get(item.id)
              : undefined;
        if (edge && edge.id !== endpointPreview?.edge.id) {
          let a: Point;
          let b: Point;
          if (record?.kind === "edge") {
            a = record.a;
            b = record.b;
          } else {
            const [endA, endB] = resolveConnectorEndpoints(edge, (id) => {
              const target = model.nodesById.get(id);
              const world = model.worldById.get(id);
              const shape = target && lookup(target.type);
              return target && world && shape?.v === target.v
                ? { node: target, world, shape }
                : undefined;
            });
            a = endpointPosition(endA);
            b = endpointPosition(endB);
          }
          const group = new Konva.Group({ listening: false });
          paint(group, edgePaint(edge, a, b, item.detail));
          attach(group);
        }
      }
    }
    if (preview?.dropTarget) {
      const target = index.get(preview.dropTarget);
      if (target?.kind === "node") {
        const shape = editor.shape(target.node.type);
        const bounds = shape?.geometry.bounds(target.node) ?? {
          ...target.node.pose,
          x: 0,
          y: 0,
          r: 0,
        };
        const corners = poseCorners(bounds).map((point) => applyTransform(target.world, point));
        overlay.add(
          new Konva.Line({
            points: corners.flatMap((point) => [point.x, point.y]),
            closed: true,
            fill: color["surface.primarySubtle"],
            opacity: size["frame.dropOpacity"],
            stroke: color["action.primary"],
            strokeWidth: size["frame.dropStroke"],
            strokeScaleEnabled: false,
            listening: false,
          }),
        );
      }
    }
    if (endpointPreview)
      paint(overlay, edgePaint(endpointPreview.edge, endpointPreview.a, endpointPreview.b, "full"));
    const zoom = view.camera.zoom;
    interface Ring {
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
    }
    const addRectRing = (b: Ring, expand: number, stroke: string, width: number): void => {
      const e = expand / zoom;
      overlay.add(
        new Konva.Rect({
          x: b.minX - e,
          y: b.minY - e,
          width: b.maxX - b.minX + 2 * e,
          height: b.maxY - b.minY + 2 * e,
          stroke,
          strokeWidth: width,
          strokeScaleEnabled: false,
          listening: false,
        }),
      );
    };
    const halo = size["selection.haloStroke"];
    const innerHalo = halo / 2;
    const outerHalo = halo + size["selection.outline"] + halo / 2;
    const addFlanks = (b: Ring): void => {
      addRectRing(b, size["selection.outline"], color["action.primary"], size["selection.outline"]);
      addRectRing(b, innerHalo, color["selection.halo"], halo);
      addRectRing(b, outerHalo, color["selection.halo"], halo);
    };
    const addLocalRing = (
      world: readonly [number, number, number, number, number, number],
      w: number,
      h: number,
      expand: number,
      stroke: string,
      width: number,
    ): void => {
      const e = expand / zoom;
      const corners = [
        { x: -e, y: -e },
        { x: w + e, y: -e },
        { x: w + e, y: h + e },
        { x: -e, y: h + e },
      ].map((point) => applyTransform(world, point));
      overlay.add(
        new Konva.Line({
          points: corners.flatMap(({ x, y }) => [x, y]),
          closed: true,
          stroke,
          strokeWidth: width,
          strokeScaleEnabled: false,
          listening: false,
        }),
      );
    };
    const addLocalFlanks = (
      world: readonly [number, number, number, number, number, number],
      w: number,
      h: number,
    ): void => {
      addLocalRing(
        world,
        w,
        h,
        size["selection.outline"],
        color["action.primary"],
        size["selection.outline"],
      );
      addLocalRing(world, w, h, innerHalo, color["selection.halo"], halo);
      addLocalRing(world, w, h, outerHalo, color["selection.halo"], halo);
    };
    const addLockBadge = (
      rec: Extract<NonNullable<ReturnType<typeof index.get>>, { kind: "node" }>,
    ): void => {
      const corner = applyTransform(rec.world, { x: rec.node.pose.w, y: 0 });
      const badge = new Konva.Group({
        x: corner.x,
        y: corner.y,
        scaleX: 1 / zoom,
        scaleY: 1 / zoom,
        listening: false,
      });
      badge.add(
        new Konva.Rect({
          x: -size["lockBadge.size"] / 2,
          y: -size["lockBadge.size"] / 2,
          width: size["lockBadge.size"],
          height: size["lockBadge.size"],
          cornerRadius: size.radius.sm,
          fill: color["surface.panel"],
          stroke: color["border.strong"],
          strokeWidth: size["selection.outlineMember"],
        }),
        new Konva.Arc({
          x: 0,
          y: size["lockBadge.shackleY"],
          innerRadius: size["lockBadge.innerRadius"],
          outerRadius: size["lockBadge.outerRadius"],
          angle: 180,
          rotation: 180,
          fill: color["text.secondary"],
        }),
        new Konva.Rect({
          x: -size["lockBadge.bodyWidth"] / 2,
          y: size["lockBadge.shackleY"],
          width: size["lockBadge.bodyWidth"],
          height: size["lockBadge.bodyHeight"],
          cornerRadius: size["lockBadge.cornerRadius"],
          fill: color["text.secondary"],
        }),
      );
      overlay.add(badge);
    };
    const multi = view.selection.length > 1;
    let union: Ring | null = null;
    for (const id of view.selection) {
      const rec = index.get(id);
      if (!rec) continue;
      if (rec.kind === "edge" && rec.edge.type === "core.connector" && !connector) {
        const preview = endpointPreview?.edge.id === id ? endpointPreview : undefined;
        for (const [point, endpoint] of [
          [preview?.a ?? rec.a, preview?.edge.a ?? rec.edge.a],
          [preview?.b ?? rec.b, preview?.edge.b ?? rec.edge.b],
        ] as const) {
          overlay.add(
            new Konva.Circle({
              ...point,
              radius: size["connector.endpointRadius"] / zoom,
              fill: endpoint.kind === "bound" ? color["action.primary"] : color["surface.panel"],
              stroke: color["action.primary"],
              strokeWidth: 2,
              strokeScaleEnabled: false,
              listening: false,
            }),
          );
        }
        continue;
      }
      const b = rec.worldBounds;
      if (multi) {
        addRectRing(
          b,
          size["selection.outlineMember"] / 2,
          color["action.primary"],
          size["selection.outlineMember"],
        );
        union =
          union === null
            ? b
            : {
                minX: Math.min(union.minX, b.minX),
                minY: Math.min(union.minY, b.minY),
                maxX: Math.max(union.maxX, b.maxX),
                maxY: Math.max(union.maxY, b.maxY),
              };
        if (rec.kind === "node" && lockedNode(model.scene, rec.node)) addLockBadge(rec);
        continue;
      }
      const showHandles =
        rec.kind === "node" &&
        rec.node.type !== "core.freehand" &&
        editor.toolTransforms() &&
        !lockedNode(model.scene, rec.node);
      if (showHandles) {
        const localPose = { ...rec.node.pose, x: 0, y: 0, r: 0 };
        addLocalFlanks(rec.world, localPose.w, localPose.h);
        const toWorld = (at: { readonly x: number; readonly y: number }): Point =>
          applyTransform(rec.world, at);
        const allowed = visibleHandleIds(rec.node.type, rec.node.pose, zoom);
        const layout = transformHandles(localPose, zoom, handleMetrics);
        const handles = layout.filter((handle) => allowed.has(handle.id));
        const rotate = handles.find((handle) => handle.id === "rotate");
        const bottomMid = layout.find((handle) => handle.id === "s");
        if (rotate && bottomMid) {
          const stemFrom = toWorld(bottomMid.at);
          const stemTo = toWorld(rotate.at);
          overlay.add(
            new Konva.Line({
              points: [stemFrom.x, stemFrom.y, stemTo.x, stemTo.y],
              stroke: color["action.primary"],
              strokeWidth: 1,
              strokeScaleEnabled: false,
              listening: false,
            }),
          );
        }
        const side = handleMetrics.handle / zoom;
        for (const handle of handles) {
          const at = toWorld(handle.at);
          if (handle.id === "rotate") {
            overlay.add(
              new Konva.Circle({
                x: at.x,
                y: at.y,
                radius: side / 2,
                fill: color["surface.panel"],
                stroke: color["action.primary"],
                strokeWidth: size["handle.stroke"],
                strokeScaleEnabled: false,
                listening: false,
              }),
            );
            continue;
          }
          overlay.add(
            new Konva.Rect({
              x: at.x - side / 2,
              y: at.y - side / 2,
              width: side,
              height: side,
              cornerRadius: size["handle.cornerRadius"] / zoom,
              fill: color["surface.panel"],
              stroke: color["action.primary"],
              strokeWidth: size["handle.stroke"],
              strokeScaleEnabled: false,
              listening: false,
            }),
          );
        }
      } else addFlanks(b);
      if (rec.kind === "node" && lockedNode(model.scene, rec.node)) addLockBadge(rec);
    }
    if (union !== null) addFlanks(union);
    if (connector?.kind === "ports") {
      for (const point of connector.points)
        overlay.add(
          new Konva.Circle({
            ...point,
            radius: size.space["1"] / view.camera.zoom,
            fill: color["surface.panel"],
            stroke: color["focus.ring"],
            strokeWidth: 2,
            strokeScaleEnabled: false,
            listening: false,
          }),
        );
    }
    const receivingNode =
      endpointPreview?.receivingNode ??
      (connector?.kind === "path" ? connector.receivingNode : undefined);
    if (receivingNode) {
      const target = index.get(receivingNode);
      if (target?.kind === "node") {
        const shape = editor.shape(target.node.type);
        const bounds = shape?.geometry.bounds(target.node) ?? {
          ...target.node.pose,
          x: 0,
          y: 0,
          r: 0,
        };
        const corners = poseCorners(bounds).map((p) => applyTransform(target.world, p));
        overlay.add(
          new Konva.Line({
            points: corners.flatMap((p) => [p.x, p.y]),
            closed: true,
            stroke: color["action.primary"],
            strokeWidth: 2,
            strokeScaleEnabled: false,
            listening: false,
          }),
        );
      }
    }
    if (connector?.kind === "path") {
      const path = connectorPath(connector.a, connector.b, connector.route === "elbow");
      const attrs = {
        points: path.flatMap(({ x, y }) => [x, y]),
        dash: [6, 4],
        stroke: color["focus.ring"],
        strokeWidth: size.space["1"] / 2,
        listening: false,
      };
      overlay.add(
        connector.endArrow === "arrow"
          ? new Konva.Arrow({
              ...attrs,
              fill: color["focus.ring"],
              pointerLength: size.space["2"],
              pointerWidth: size.space["2"],
            })
          : new Konva.Line(attrs),
      );
      if (connector.receivingNode)
        overlay.add(
          new Konva.Circle({
            ...connector.b,
            radius: size.space["2"] / view.camera.zoom,
            fill: color["focus.ring"],
            listening: false,
          }),
        );
    }
    for (const line of preview?.guides ?? []) {
      overlay.add(
        new Konva.Line({
          points: [line.from.x, line.from.y, line.to.x, line.to.y],
          stroke: color["action.primary"],
          strokeWidth: size["canvas.guide.lineWidth"],
          strokeScaleEnabled: false,
          listening: false,
        }),
      );
      if (line.gap !== undefined)
        overlay.add(
          new Konva.Text({
            x: (line.from.x + line.to.x) / 2,
            y: (line.from.y + line.to.y) / 2,
            text: String(Math.round(line.gap)),
            fontSize: typography.metadata.size / view.camera.zoom,
            fill: color["action.primary"],
            listening: false,
          }),
        );
    }
    if (preview?.marquee)
      overlay.add(
        new Konva.Rect({
          ...preview.marquee,
          width: preview.marquee.w,
          height: preview.marquee.h,
          fill: color["selection.marqueeFill"],
          opacity: size["selection.marqueeOpacity"],
          stroke: color["action.primary"],
          strokeWidth: 1,
          strokeScaleEnabled: false,
          listening: false,
        }),
      );
    if (!shapesClean) {
      const cameraOnly =
        reusable &&
        !paintChanged &&
        previousShapes !== null &&
        previousShapes.hoveredFrameId === hoveredFrameId &&
        previousShapes.viewport.width === viewport.width &&
        previousShapes.viewport.height === viewport.height;
      const scaling = previousZoom !== displayCamera.zoom || zoomPreview;
      if (!cameraOnly) panSurface.clear();
      const copied = cameraOnly && panSurface.draw(painted.size, scaling);
      if (!copied) shapes.draw();
      zoomPreview = copied && scaling;
      clearTimeout(settleTimer);
      if (zoomPreview || (cameraOnly && !copied)) {
        settleTimer = setTimeout(() => {
          panSurface.clear();
          if (zoomPreview) shapes.draw();
          zoomPreview = false;
          container.dataset["cameraSettled"] = cameraAnim === null ? "true" : "false";
        }, 150);
      }
    }
    container.dataset["cameraSettled"] = !zoomPreview && cameraAnim === null ? "true" : "false";
    overlay.draw();
    redrawPresence();
    for (const { id, error } of paintFailures) {
      try {
        options.onProblem?.(id, error);
      } catch {
        // A host diagnostic callback must not interrupt rendering or delivery for other nodes.
        continue;
      }
    }
    options.onFrame?.();
  };
  const frames = createFrameLoop(draw);
  requestDrawImpl = () => {
    frames.request();
  };
  const pointer = (event: PointerEvent): ToolPointer | null => {
    const rect = container.getBoundingClientRect(),
      camera = editor.view().camera;
    const result = clientToWorld(
      camera,
      { x: event.clientX, y: event.clientY },
      { x: rect.left, y: rect.top },
    );
    if (!result.ok) return null;
    const model = updateIndex();
    const pointerType =
      event.pointerType === "touch" ? "touch" : event.pointerType === "pen" ? "pen" : "mouse";
    return {
      world: result.value,
      pointerType,
      buttons: event.buttons,
      modifiers: { shift: event.shiftKey, alt: event.altKey, meta: event.metaKey || event.ctrlKey },
      targets: hitTest({
        selection: editor.view().selection,
        scene: model.scene,
        index,
        lookup,
        world: result.value,
        toleranceCss:
          event.pointerType === "mouse" ? size["hitTolerance.mouse"] : size["hitTolerance.touch"],
        zoom: camera.zoom,
        pointerType,
      }),
    };
  };
  const down = (event: PointerEvent): void => {
    if (activePointer !== undefined) {
      if (draggingEndpoint && event.pointerType === "touch") {
        endpointDrag.cancel();
        endpointCancelled = true;
        frames.request();
      }
      return;
    }
    if (event.button !== 0) return;
    const p = pointer(event);
    if (!p) return;
    event.preventDefault();
    activePointer = event.pointerId;
    lastPointer = p;
    container.setPointerCapture(event.pointerId);
    const view = editor.view();
    if (
      (view.tool === "core.select" ||
        view.tool === options.connectorSelectTool ||
        options.connectorHandlesEnabled?.() === true) &&
      endpointDrag.begin(p)
    ) {
      draggingEndpoint = true;
      frames.request();
      return;
    }
    const target = p.targets[0];
    const record = target && index.get(target);
    editor.pointer("down", p);
    if (
      view.tool !== "core.select" &&
      view.tool === options.connectorSelectTool &&
      record &&
      record.kind === "edge" &&
      record.edge.type === "core.connector"
    ) {
      const id = record.edge.id;
      const ids = !p.modifiers.shift
        ? [id]
        : view.selection.includes(id)
          ? view.selection.filter((selected) => selected !== id)
          : [...view.selection, id];
      editor.execute("core.select.set", { ids }, "host");
    }
    frames.request();
  };
  const move = (event: PointerEvent): void => {
    if (activePointer !== undefined && event.pointerId !== activePointer) return;
    const p = pointer(event);
    if (!p) return;
    lastPointer = p;
    pendingMove = p;
    frames.request();
  };
  const release = (): void => {
    const id = activePointer;
    activePointer = undefined;
    draggingEndpoint = false;
    endpointCancelled = false;
    if (id !== undefined && container.hasPointerCapture(id)) container.releasePointerCapture(id);
  };
  const up = (event: PointerEvent): void => {
    if (event.pointerId !== activePointer) return;
    const p = pointer(event);
    pendingMove = null;
    if (p) {
      lastPointer = p;
      if (draggingEndpoint) {
        if (!endpointCancelled) endpointDrag.end(p);
      } else editor.pointer("up", p);
    }
    endpointDrag.cancel();
    release();
    frames.request();
  };
  const cancel = (event?: PointerEvent): void => {
    if (activePointer === undefined || (event && event.pointerId !== activePointer)) return;
    pendingMove = null;
    if (draggingEndpoint) endpointDrag.cancel();
    else if (lastPointer) editor.pointer("cancel", lastPointer);
    release();
    frames.request();
  };
  const leave = (): void => {
    if (activePointer !== undefined) return;
    if (editor.preview()?.connector?.kind === "ports" && lastPointer) {
      editor.pointer("cancel", lastPointer);
    }
    lastPointer = null;
    pendingMove = null;
    frames.request();
  };
  const wheel = (event: WheelEvent): void => {
    event.preventDefault();
    instantCamera = true;
    const rect = container.getBoundingClientRect();
    const motion = wheelNavigation(editor.view().grid?.wheel, event, viewport.height);
    if ("factor" in motion)
      editor.execute(
        "core.view.zoom",
        { ...motion, at: { x: event.clientX - rect.left, y: event.clientY - rect.top } },
        "host",
      );
    else editor.execute("core.view.pan", motion, "host");
  };
  const observer = new ResizeObserver(() => {
    if (disposed) return;
    viewport = {
      width: Math.max(1, container.clientWidth),
      height: Math.max(1, container.clientHeight),
    };
    stage.size(viewport);
    editor.setViewport(viewport);
    options.onViewport?.(viewport);
    frames.request();
  });
  observer.observe(container);
  editor.setViewport(viewport);
  options.onViewport?.(viewport);
  // Pointer handlers own canvas taps. A compatibility click can otherwise land
  // on a sheet that opened under the finger during the same gesture.
  const finishTouch = (event: TouchEvent): void => {
    if (event.target instanceof HTMLCanvasElement && event.cancelable) event.preventDefault();
  };
  container.addEventListener("touchend", finishTouch, { passive: false });
  container.addEventListener("pointerdown", down);
  container.addEventListener("pointermove", move);
  container.addEventListener("pointerleave", leave);
  container.addEventListener("pointerup", up);
  container.addEventListener("pointercancel", cancel);
  container.addEventListener("lostpointercapture", cancel);
  container.addEventListener("wheel", wheel, { passive: false });
  const cleanups = [
    editor.session.subscribe(() => {
      frames.request();
    }),
    editor.session.subscribeStatus(() => {
      const { seq } = editor.session.snapshot();
      for (const [id, entry] of assetCache) {
        if (shouldRetry(id, entry, seq)) {
          assetGen += 1;
          frames.request();
          break;
        }
      }
    }),
    editor.subscribeView(() => {
      const target = editor.view().camera;
      if (
        target.zoom !== displayCamera.zoom ||
        target.offsetX !== displayCamera.offsetX ||
        target.offsetY !== displayCamera.offsetY
      ) {
        container.dataset["cameraSettled"] = "false";
      }
      frames.request();
    }),
    editor.subscribePreview(() => {
      frames.request();
    }),
    editor.subscribeAvailability(() => {
      const before = renderCache.builds();
      updateIndex();
      if (renderCache.builds() !== before) {
        regGen += 1;
        frames.request();
      }
    }),
  ];
  const fonts =
    typeof document !== "undefined" ? (document as { fonts?: EventTarget }).fonts : undefined;
  if (fonts && typeof fonts.addEventListener === "function") {
    const onFontsLoaded = (): void => {
      fontGen += 1;
      frames.request();
    };
    fonts.addEventListener("loadingdone", onFontsLoaded);
    cleanups.push(() => {
      fonts.removeEventListener("loadingdone", onFontsLoaded);
    });
  }
  container.dataset["cameraSettled"] = "true";
  const mounted: StageContainer = container;
  mounted[readPaintedCamera] = () => ({ ...displayCamera });
  frames.request();
  return {
    dispose() {
      if (disposed) return;
      cancel();
      disposed = true;
      clearTimeout(settleTimer);
      if (cameraFrameId !== undefined) {
        cancelAnimationFrame(cameraFrameId);
        cameraFrameId = undefined;
      }
      frames.dispose();
      presenceFrames.dispose();
      stopPresence?.();
      observer.disconnect();
      for (const cleanup of cleanups) cleanup();
      container.removeEventListener("touchend", finishTouch);
      container.removeEventListener("pointerdown", down);
      container.removeEventListener("pointermove", move);
      container.removeEventListener("pointerleave", leave);
      container.removeEventListener("pointerup", up);
      container.removeEventListener("pointercancel", cancel);
      container.removeEventListener("lostpointercapture", cancel);
      container.removeEventListener("wheel", wheel);
      detachGuides();
      for (const tile of hatchTiles.values()) tile.onload = null;
      hatchTiles.clear();
      panSurface.clear();
      painted.clear();
      renderCache.dispose();
      for (const cancelDecode of pendingDecodes) cancelDecode();
      for (const entry of assetCache.values()) {
        if (entry.status === "ready") {
          if ("close" in entry.image && typeof entry.image.close === "function") {
            entry.image.close();
          }
          if (entry.url) URL.revokeObjectURL(entry.url);
        }
      }
      assetCache.clear();
      stage.destroy();
      grid.dispose();
      mount.remove();
      mounted[readPaintedCamera] = undefined;
      delete container.dataset["cameraSettled"];
      container.style.touchAction = oldTouchAction;
    },
  };
}
