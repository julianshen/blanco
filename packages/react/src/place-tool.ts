import { shapes, type ShapeType } from "./shape-choices";
import type { ToolDefinition, ToolPointer } from "@blanco/editor";
import { snapGridPose } from "@blanco/geometry";
import type { Id, JsonValue } from "@blanco/model";

export const TEXT_TOOL_ID = "blanco.react.text";
const DRAG_THRESHOLD_PX = 4;
const MIN_PLACE_SIZE = 16;

export type PlaceableType = "core.sticky" | "core.text" | ShapeType | "core.section";

export const PLACEABLE_TYPES: readonly PlaceableType[] = [
  "core.sticky",
  ...shapes.map(([type]) => type),
  "core.section",
  "core.text",
];

export function placeToolId(type: PlaceableType): string {
  return type === "core.text" ? TEXT_TOOL_ID : `blanco.react.place.${type}`;
}

export function placeTypeForTool(toolId: string): PlaceableType | null {
  if (toolId === TEXT_TOOL_ID) return "core.text";
  for (const type of PLACEABLE_TYPES) {
    if (type !== "core.text" && toolId === `blanco.react.place.${type}`) return type;
  }
  return null;
}

export interface PlacePose {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface KeepPlacingStore {
  readonly read: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly set: (next: boolean) => void;
}

export function createKeepPlacingStore(): KeepPlacingStore {
  let active = false;
  const listeners = new Set<() => void>();
  return {
    read: () => active,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (next) => {
      if (active === next) return;
      active = next;
      for (const listener of listeners) listener();
    },
  };
}

/** Parameterised arm-then-place tool for sticky, text, shapes, and sections. */
export function createPlaceTool(
  type: PlaceableType,
  writable: () => boolean,
  openText: (id: Id) => void,
  place: (type: PlaceableType, pose: PlacePose, dragged: boolean) => void,
  placementProps?: (type: string) => Record<string, JsonValue>,
): ToolDefinition {
  let drag: { start: ToolPointer["world"]; moved: boolean; target: Id | undefined } | null = null;

  const defaultSize = (
    shapePose: { readonly w: number; readonly h: number } | undefined,
  ): { readonly w: number; readonly h: number } =>
    shapePose ?? (type === "core.text" ? { w: 240, h: 48 } : { w: 160, h: 160 });

  return {
    id: placeToolId(type),
    onPointerDown(context, pointer) {
      const target = pointer.targets.find((id) => id !== "__place_ghost__");
      drag = { start: pointer.world, moved: false, target };
      if (type === "core.text" && target !== undefined) context.setView({ selection: [target] });
    },
    onPointerMove(context, pointer) {
      if (!drag) {
        const shape = context.shape(type);
        if (!shape || !writable()) return;
        const defaults = shape.defaults();
        const size = defaultSize(defaults.pose);
        const rawPose = {
          x: pointer.world.x - size.w / 2,
          y: pointer.world.y - size.h / 2,
          w: size.w,
          h: size.h,
          r: 0,
        };
        const pose = context.view.grid?.snap ? snapGridPose(rawPose) : rawPose;
        context.setPreview({
          nodes: [
            {
              ...defaults,
              props: { ...defaults.props, ...placementProps?.(type) },
              id: "__place_ghost__",
              ...(type === "core.text" ? { texts: { body: "Text" } } : {}),
              type: shape.type,
              v: shape.v,
              order: "z",
              parentId: null,
              assetIds: [],
              pose,
            },
          ],
          edges: [],
        });
        return;
      }
      const dx = pointer.world.x - drag.start.x;
      const dy = pointer.world.y - drag.start.y;
      if (!drag.moved && Math.hypot(dx, dy) * context.view.camera.zoom < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      context.setPreview({
        ...(context.view.grid?.dimensions !== false
          ? {
              dimensions: {
                anchor: pointer.world,
                action: "create",
                boxes: [
                  {
                    minX: 0,
                    minY: 0,
                    maxX: Math.max(MIN_PLACE_SIZE, Math.abs(dx)),
                    maxY: Math.max(MIN_PLACE_SIZE, Math.abs(dy)),
                  },
                ],
              },
            }
          : {}),
        nodes: [],
        edges: [],
        marquee: {
          x: Math.min(drag.start.x, pointer.world.x),
          y: Math.min(drag.start.y, pointer.world.y),
          w: Math.abs(dx),
          h: Math.abs(dy),
        },
      });
    },
    onPointerUp(context, pointer) {
      const saved = drag;
      drag = null;
      context.setPreview(null);
      if (type === "core.text") {
        const target = saved?.target ?? pointer.targets.find((id) => id !== "__place_ghost__");
        if (target !== undefined) {
          if (writable()) openText(target);
          return;
        }
      }
      if (!saved || !writable()) return;
      const moved =
        saved.moved ||
        Math.hypot(pointer.world.x - saved.start.x, pointer.world.y - saved.start.y) *
          context.view.camera.zoom >=
          DRAG_THRESHOLD_PX;
      const size = defaultSize(context.shape(type)?.defaults().pose);
      const pose: PlacePose = moved
        ? {
            x: Math.min(saved.start.x, pointer.world.x),
            y: Math.min(saved.start.y, pointer.world.y),
            w: Math.max(MIN_PLACE_SIZE, Math.abs(pointer.world.x - saved.start.x)),
            h: Math.max(MIN_PLACE_SIZE, Math.abs(pointer.world.y - saved.start.y)),
          }
        : {
            x: saved.start.x - size.w / 2,
            y: saved.start.y - size.h / 2,
            w: size.w,
            h: size.h,
          };
      place(type, pose, moved);
    },
    cancel(context) {
      drag = null;
      context.setPreview(null);
    },
  };
}
