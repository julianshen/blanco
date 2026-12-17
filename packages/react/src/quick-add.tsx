import { useMemo, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import {
  adjacentDirections,
  adjacentPlacement,
  quickAddName,
  visibleHandleIds,
  transformHandles,
  type AdjacentDirection,
  type Camera,
} from "@blanco/editor";
import {
  applyTransform,
  composeTransforms,
  isOutlineShape,
  poseCorners,
  poseToTransform,
  shapeOutline,
} from "@blanco/geometry";
import { closedFill, stickyFill, handleMetrics } from "@blanco/konva";
import type { Pose, SceneNode } from "@blanco/model";
import { color, size } from "@blanco/theme";
import { useBoardContext } from "./board-provider";
import { EDIT_TEXT_ID, editableNode } from "./canvas-editing";
import { freePlace, inset, revealPoint, type Area } from "./floating-placement";
import { phoneCorners, phoneHandleSize, phoneLinkClearance } from "./phone-resize";
import { nodeTransform } from "./phone-geometry";

import { usePhoneWorkspace } from "./phone-workspace";

const SIDE_FRACTION = 0.75;

/** Restrict the placement search to the part of the workspace on the named side. */
export function sideArea(
  area: Area,
  bounds: { left: number; right: number; top: number; bottom: number },
  side: AdjacentDirection,
): Area {
  // freePlace applies the workspace inset on every edge of its search rectangle.
  // Only the real viewport edges need that inset. A button may touch the object
  // on its named side, with its centre anywhere along the length of that side.
  const reach = size["target.min"] / 2 + inset;
  let left = area.x,
    right = area.x + area.width;
  let top = area.y,
    bottom = area.y + area.height;
  if (side === "left" || side === "right") {
    top = Math.max(top, bounds.top - reach);
    bottom = Math.min(bottom, bounds.bottom + reach);
    if (side === "left") right = Math.min(right, bounds.left + inset);
    else left = Math.max(left, bounds.right - inset);
  } else {
    left = Math.max(left, bounds.left - reach);
    right = Math.min(right, bounds.right + reach);
    if (side === "above") bottom = Math.min(bottom, bounds.top + inset);
    else top = Math.max(top, bounds.bottom - inset);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function QuickAddHandles({
  nodes,
  source,
  camera,
  mobile,
  stage,
}: {
  nodes: readonly SceneNode[];
  source: SceneNode;
  camera: Camera;
  mobile: boolean;
  stage: RefObject<HTMLElement | null>;
}): ReactNode {
  const { editor, phone, selectTool, onProblem } = useBoardContext();
  const state = useSyncExternalStore(phone.subscribe, phone.read, phone.read);
  const [hover, setHover] = useState<AdjacentDirection | null>(null);
  const area = usePhoneWorkspace(stage, mobile);
  const name = quickAddName(source.type);
  const editable = useMemo(() => name && editableNode(nodes, source.id), [name, nodes, source.id]);
  if (
    !name ||
    editor.shape(source.type)?.v !== source.v ||
    !editable ||
    (mobile
      ? state.mode !== "select" || state.sheet !== "closed" || state.menu !== null
      : editor.view().tool !== selectTool)
  )
    return null;
  const parent = nodeTransform(nodes, source.parentId);
  const bounds = (pose: Pose) => {
    const corners = poseCorners(pose).map((p) => applyTransform(parent, p));
    const xs = corners.map((p) => p.x * camera.zoom + camera.offsetX),
      ys = corners.map((p) => p.y * camera.zoom + camera.offsetY);
    return {
      left: Math.min(...xs),
      top: Math.min(...ys),
      right: Math.max(...xs),
      bottom: Math.max(...ys),
    };
  };
  const b = bounds(source.pose);
  const target = mobile ? size["target.min"] : size["selection.handleHit"];
  const radius = mobile ? handleMetrics.touchHit / 2 : handleMetrics.mouseHit;
  const handleInset = target / 2 + radius;
  const visible = visibleHandleIds(source.type, source.pose, camera.zoom);
  const handles = transformHandles(source.pose, camera.zoom, handleMetrics)
    .filter((h) => visible.has(h.id))
    .map((h) => {
      const point = applyTransform(parent, h.at);
      return {
        x: point.x * camera.zoom + camera.offsetX,
        y: point.y * camera.zoom + camera.offsetY,
      };
    });
  const verticalInset = mobile ? handleInset : size.space["2"] / 2;
  const occupied: Area[] = mobile
    ? phoneCorners(nodes, source, camera).map((p) => ({
        x: p.x - phoneHandleSize / 2,
        y: p.y - phoneHandleSize / 2,
        width: phoneHandleSize,
        height: phoneHandleSize,
      }))
    : [];
  if (mobile && source.props["link"])
    occupied.push({
      x: b.right + phoneLinkClearance,
      y: b.top - target,
      width: target,
      height: target,
    });
  if (
    mobile &&
    (!area ||
      b.right < area.x ||
      b.left > area.x + area.width ||
      b.bottom < area.y ||
      b.top > area.y + area.height)
  )
    return null;
  const ghost = hover ? adjacentPlacement(nodes, source, hover).pose : null;
  const ghostTransform = ghost && composeTransforms(parent, poseToTransform(ghost));
  const clipPath =
    ghost && isOutlineShape(source.type)
      ? `polygon(${shapeOutline(source.type, ghost.w, ghost.h)
          .map(({ x, y }) => `${String(x)}px ${String(y)}px`)
          .join(",")})`
      : name === "diamond"
        ? "polygon(50% 0,100% 50%,50% 100%,0 50%)"
        : undefined;
  return (
    <>
      {ghost && ghostTransform && (
        <div
          className="blanco-quick-add-ghost"
          aria-hidden="true"
          style={{
            position: "absolute",
            pointerEvents: "none",
            left: camera.offsetX,
            top: camera.offsetY,
            width: ghost.w,
            height: ghost.h,
            transformOrigin: "0 0",
            transform: `scale(${String(camera.zoom)}) matrix(${ghostTransform.join(",")})`,
            background:
              name === "sticky"
                ? stickyFill(source.props["color"])
                : closedFill(source.props).effective,
            opacity: size["selection.marqueeOpacity"],
            outline: `${String(size["selection.previewOutline"])}px solid ${color["focus.ring"]}`,
            borderRadius: name === "ellipse" ? "50%" : undefined,
            clipPath,
          }}
        />
      )}
      {adjacentDirections.map((dir) => {
        let x =
          dir === "left"
            ? b.left - handleInset
            : dir === "right"
              ? b.right + handleInset
              : b.left + (b.right - b.left) * SIDE_FRACTION;
        let y =
          dir === "above"
            ? b.top - verticalInset
            : dir === "below"
              ? b.bottom + verticalInset + (mobile ? handleMetrics.rotateGap : 0)
              : b.top + (b.bottom - b.top) * SIDE_FRACTION;
        // Compare the entire button hit rectangle with each circular transform target.
        const needsClearance = handles.some(
          (h) =>
            Math.hypot(
              Math.max(0, Math.abs(h.x - x) - target / 2),
              Math.max(0, Math.abs(h.y - y) - target / 2),
            ) < radius,
        );
        if (needsClearance) {
          if (dir === "above") y = Math.min(b.top, ...handles.map((h) => h.y)) - handleInset;
          if (dir === "below") y = Math.max(b.bottom, ...handles.map((h) => h.y)) + handleInset;
          if (dir === "left") x = Math.min(b.left, ...handles.map((h) => h.x)) - handleInset;
          if (dir === "right") x = Math.max(b.right, ...handles.map((h) => h.x)) + handleInset;
        }
        if (mobile && area) {
          const preferred = { x: x - target / 2, y: y - target / 2, width: target, height: target };
          const position = freePlace(sideArea(area, b, dir), preferred, occupied);
          if (!position) return null;
          x = position.x + target / 2;
          y = position.y + target / 2;
          occupied.push({ ...position, width: target, height: target });
        }
        return (
          <button
            key={dir}
            data-blanco-quick-add=""
            data-blanco-quick-clearance={needsClearance || undefined}
            type="button"
            aria-label={`Add ${name} ${dir === "left" || dir === "right" ? "to the " : ""}${dir}`}
            style={{
              position: "absolute",
              left: x - target / 2,
              top: y - target / 2,
              width: target,
              height: target,
              background: "transparent",
              border: 0,
              padding: 0,
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
            onMouseEnter={() => {
              setHover(dir);
            }}
            onMouseLeave={() => {
              setHover(null);
            }}
            onFocus={(event) => {
              const element = event.currentTarget;
              if (element.matches(":focus-visible")) {
                const rect = element.getBoundingClientRect();
                const hit = element.ownerDocument.elementFromPoint(
                  rect.x + rect.width / 2,
                  rect.y + rect.height / 2,
                );
                const stage =
                  element.parentElement?.querySelector<HTMLElement>("[data-blanco-stage]");
                if (stage && !element.contains(hit)) {
                  const safe = revealPoint(stage, x, y, target / 2);
                  editor.execute(
                    "core.view.set",
                    {
                      camera: {
                        ...camera,
                        offsetX: camera.offsetX + safe.x - x,
                        offsetY: camera.offsetY + safe.y - y,
                      },
                    },
                    "keyboard",
                  );
                }
              }
              setHover(dir);
            }}
            onBlur={() => {
              setHover(null);
            }}
            onClick={() => {
              const result = editor.execute(
                "core.node.quickAdd",
                { id: source.id, direction: dir },
                mobile ? "touch" : "host",
              );
              if (!result.ok) {
                onProblem?.(result.problem);
                return;
              }
              const id = editor.view().selection[0];
              if (id) {
                if (mobile) phone.inspect(id, true);
                else editor.execute(EDIT_TEXT_ID, id, "host");
              }
            }}
          >
            <span
              style={{
                width: mobile ? size["phone.quickAddGlyph"] : size["selection.handle"],
                height: mobile ? size["phone.quickAddGlyph"] : size["selection.handle"],
                borderRadius: "50%",
                background: color["action.primary"],
              }}
            />
          </button>
        );
      })}
    </>
  );
}
