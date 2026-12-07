import Konva from "konva";
import type { Camera } from "@blanco/editor";
import type { Cleanup, Id, Point, PresenceValue } from "@blanco/model";
import { color, size, type as typography, type ColorToken } from "@blanco/theme";
import type { SceneIndex } from "./scene-index";

export type PresenceColor = Extract<ColorToken, `presence.${number}`>;

export interface StagePresenceMember {
  readonly actorId: Id;
  readonly name: string;
  readonly color: PresenceColor;
  readonly value: PresenceValue;
}

export interface StagePresence {
  readonly read: () => readonly StagePresenceMember[];
  readonly subscribe: (listener: () => void) => Cleanup;
}

export interface PresenceViewport {
  readonly topInset?: number;
  readonly width: number;
  readonly height: number;
}

interface PlacedChip {
  x: number;
  y: number;
  width: number;
  height: number;
  stackDepth: number;
  overflow: number;
  overflowLabel?: Konva.Label;
}

const MAX_STACK_DEPTH = 3;

const overlaps = (
  a: { x: number; y: number; width: number; height: number },
  b: PlacedChip,
  gap: number,
): boolean =>
  a.x < b.x + b.width + gap &&
  a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap &&
  a.y + a.height + gap > b.y;

const clampCoord = (
  value: number,
  extent: number,
  limit: number,
  margin: number,
  inset = 0,
): number => {
  if (limit <= 0) return value;
  const start = Math.max(0, Math.min(inset, limit - extent));
  const gap = limit - start > margin * 2 + extent ? margin : 0;
  const min = start + gap;
  const max = Math.max(min, limit - gap - extent);
  return Math.max(min, Math.min(max, value));
};

export function drawPresence(
  layer: Konva.Layer,
  members: readonly StagePresenceMember[],
  index: SceneIndex,
  camera: Camera,
  viewport?: PresenceViewport,
): void {
  layer.destroyChildren();
  const stage = layer.getStage() as Konva.Stage | null;
  const view: PresenceViewport = viewport ?? {
    width: stage ? stage.width() : 0,
    height: stage ? stage.height() : 0,
  };
  const screen = ({ x, y }: Point): Point => ({
    x: x * camera.zoom + camera.offsetX,
    y: y * camera.zoom + camera.offsetY,
  });
  const margin = size.space["2"];
  const gap = size.space["1"];
  const haloWidth = size["presence.outline"] + 2;
  const strokeWidth = size["presence.outline"];
  const placed: PlacedChip[] = [];

  const makeChip = (
    text: string,
    fill: string,
    textColor: string,
    name: string,
  ): { label: Konva.Label; width: number; height: number } => {
    const label = new Konva.Label({ x: 0, y: 0, listening: false, name });
    const content = new Konva.Text({
      text,
      fontSize: typography.tooltip.size,
      padding: size.space["1"],
      fill: textColor,
      listening: false,
    });
    const bg = new Konva.Tag({ fill, cornerRadius: size.radius.pill, listening: false });
    label.add(bg, content);
    return { label, width: content.width(), height: content.height() };
  };

  const placeTag = (at: Point, text: string, fill: string, above = false): void => {
    const { label, width, height } = makeChip(text, fill, color["text.onPrimary"], "presence-chip");
    const x = clampCoord(at.x, width, view.width, margin);
    let y = clampCoord(above ? at.y - height : at.y, height, view.height, margin, view.topInset);

    let rootHit: PlacedChip | undefined;
    let stackDepth = 1;
    let bumped = true;
    while (bumped) {
      bumped = false;
      for (const existing of placed) {
        if (overlaps({ x, y, width, height }, existing, gap)) {
          rootHit ??= existing;
          stackDepth = Math.max(stackDepth, existing.stackDepth + 1);
          const nextY = existing.y + existing.height + gap;
          if (view.height <= 0 || nextY + height <= view.height - margin) {
            y = nextY;
            bumped = true;
            break;
          }
          // No vertical room left: collapse into overflow on the colliding stack
          stackDepth = MAX_STACK_DEPTH + 1;
          break;
        }
      }
      if (stackDepth > MAX_STACK_DEPTH) break;
    }

    if (stackDepth > MAX_STACK_DEPTH && rootHit) {
      rootHit.overflow += 1;
      const badgeText = `+${String(rootHit.overflow)}`;
      if (rootHit.overflowLabel) {
        const textNode = rootHit.overflowLabel.getText();
        textNode.text(badgeText);
      } else {
        const badge = makeChip(
          badgeText,
          color["surface.inverse"],
          color["text.onInverse"],
          "presence-overflow",
        );
        const bx = clampCoord(rootHit.x + rootHit.width + gap, badge.width, view.width, margin);
        const by = clampCoord(rootHit.y, badge.height, view.height, margin, view.topInset);
        badge.label.position({ x: bx, y: by });
        rootHit.overflowLabel = badge.label;
        layer.add(badge.label);
      }
      return;
    }

    label.position({ x, y });
    layer.add(label);
    placed.push({ x, y, width, height, stackDepth, overflow: 0 });
  };

  for (const member of members) {
    const paint = color[member.color];
    const { cursor, selection, text } = member.value;
    const textId = text ? ("nodeId" in text.at ? text.at.nodeId : text.at.edgeId) : undefined;
    for (const id of new Set(textId === undefined ? selection : [...selection, textId])) {
      const record = index.get(id);
      if (!record) continue;
      const b = record.worldBounds;
      const at = screen({ x: b.minX, y: b.minY });
      const end = screen({ x: b.maxX, y: b.maxY });
      if (record.kind === "edge") {
        const a = screen(record.a);
        const c = screen(record.b);
        layer.add(
          new Konva.Line({
            points: [a.x, a.y, c.x, c.y],
            stroke: color["selection.halo"],
            strokeWidth: haloWidth,
            listening: false,
          }),
          new Konva.Line({
            points: [a.x, a.y, c.x, c.y],
            stroke: paint,
            strokeWidth,
            listening: false,
          }),
        );
      } else {
        layer.add(
          new Konva.Rect({
            ...at,
            width: end.x - at.x,
            height: end.y - at.y,
            stroke: color["selection.halo"],
            strokeWidth: haloWidth,
            listening: false,
          }),
          new Konva.Rect({
            ...at,
            width: end.x - at.x,
            height: end.y - at.y,
            stroke: paint,
            strokeWidth,
            listening: false,
          }),
        );
      }
      placeTag(
        at,
        id === textId ? `${member.name} · ${member.value.device}` : member.name,
        paint,
        true,
      );
    }
    if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
      const at = screen(cursor);
      layer.add(
        new Konva.Line({
          ...at,
          points: [0, 0, 4.5, 18, 9, 9, 18, 9],
          closed: true,
          fill: paint,
          stroke: color["surface.panel"],
          strokeWidth,
          listening: false,
          name: "presence-cursor",
        }),
      );
      placeTag({ x: at.x + size.space["3"], y: at.y + size.space["4"] }, member.name, paint);
    }
  }

  layer.draw();
}
