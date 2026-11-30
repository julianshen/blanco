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

export function drawPresence(
  layer: Konva.Layer,
  members: readonly StagePresenceMember[],
  index: SceneIndex,
  camera: Camera,
): void {
  layer.destroyChildren();
  const screen = ({ x, y }: Point): Point => ({
    x: x * camera.zoom + camera.offsetX,
    y: y * camera.zoom + camera.offsetY,
  });
  const strokeWidth = size.space["1"] / 4;
  const tag = (at: Point, text: string, fill: string, above = false): void => {
    const label = new Konva.Label({ ...at, listening: false });
    const content = new Konva.Text({
      text,
      fontSize: typography.caption.size,
      padding: size.space["1"],
      fill: color["surface.panel"],
      listening: false,
    });
    label.add(new Konva.Tag({ fill, cornerRadius: size.radius.sm, listening: false }), content);
    if (above) label.y(at.y - content.height());
    layer.add(label);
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
        const a = screen(record.a),
          b = screen(record.b);
        layer.add(
          new Konva.Line({
            points: [a.x, a.y, b.x, b.y],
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
            stroke: paint,
            strokeWidth,
            listening: false,
          }),
        );
      }
      tag(at, id === textId ? `${member.name} · ${member.value.device}` : member.name, paint, true);
    }
    if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
      const at = screen(cursor);
      const unit = size.space["1"];
      layer.add(
        new Konva.Line({
          ...at,
          points: [0, 0, unit, unit * 4, unit * 2, unit * 2, unit * 4, unit * 2],
          closed: true,
          fill: paint,
          stroke: color["surface.panel"],
          strokeWidth,
          listening: false,
        }),
      );
      tag({ x: at.x + unit * 2, y: at.y + unit * 4 }, member.name, paint);
    }
  }

  layer.draw();
}
