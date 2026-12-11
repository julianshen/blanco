import { useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { tidyLine, tidyPoses, type Camera } from "@blanco/editor";
import { applyTransform } from "@blanco/geometry";
import type { SceneNode } from "@blanco/model";
import { size, color } from "@blanco/theme";
import { useBoardContext } from "./board-provider";
import { nodeTransform, localVector } from "./phone-geometry";
import { editableNode } from "./canvas-editing";

interface Drag {
  kind: "gap" | "reorder";
  index: number;
  x: number;
  y: number;
  delta: number;
  pointer: number;
  reorderStarted: boolean;
}
export function TidyHandles({
  nodes,
  ids,
  camera,
}: {
  nodes: readonly SceneNode[];
  ids: readonly string[];
  camera: Camera;
}): ReactNode {
  const { editor, onProblem, selectTool } = useBoardContext();
  const line = useMemo(() => {
    const selected = new Set(ids);
    const ns = nodes.filter((n) => selected.has(n.id));
    if (ns.length !== ids.length || ns.some((n) => n.locked)) return null;
    const layout = tidyLine(ns);
    const first = layout?.members[0];
    // Members of a tidy line share their entire ancestor chain.
    return first && editableNode(nodes, first.node.id) ? layout : null;
  }, [nodes, ids]);
  const [drag, setDrag] = useState<Drag | null>(null);
  if (!line || editor.view().tool !== selectTool) return null;
  const first = line.members[0];
  if (!first) return null;
  const parent = nodeTransform(nodes, first.node.parentId);
  const screen = (along: number, cross: number) => {
    const point = applyTransform(
      parent,
      line.axis === "x" ? { x: along, y: cross } : { x: cross, y: along },
    );
    return { x: point.x * camera.zoom + camera.offsetX, y: point.y * camera.zoom + camera.offsetY };
  };
  const change = (d: Drag) => {
    const m = line.members[d.index],
      next = line.members[d.index + 1];
    if (!m) return { gap: line.gap };
    if (d.kind === "gap" && next) return { gap: Math.max(0, next.start - m.end + d.delta) };
    const centre = (m.start + m.end) / 2 + d.delta;
    return {
      gap: line.gap,
      move: {
        id: m.node.id,
        index: line.members.filter((v) => v !== m && (v.start + v.end) / 2 < centre).length,
      },
    };
  };
  const delta = (e: PointerEvent, d: Drag) =>
    localVector(nodes, first.node.parentId, {
      x: (e.clientX - d.x) / camera.zoom,
      y: (e.clientY - d.y) / camera.zoom,
    })[line.axis];
  const proposal = drag ? change(drag) : null;
  const poses = proposal ? tidyPoses(line, proposal.gap, proposal.move) : null;
  const controls = line.members.flatMap((m, index) => {
    const next = line.members[index + 1];
    const dot = { kind: "reorder" as const, index, along: (m.start + m.end) / 2, cross: m.cross };
    const dotHit = size["selection.handle"] + size.space["1"];
    const dots = Math.min(m.node.pose.w, m.node.pose.h) * camera.zoom >= 2 * dotHit ? [dot] : [];
    return next
      ? [
          ...dots,
          {
            kind: "gap" as const,
            index,
            along: (m.end + next.start) / 2,
            cross: (m.cross + next.cross) / 2,
          },
        ]
      : dots;
  });
  return (
    <>
      {poses &&
        line.members.map((m) => {
          const p = poses.get(m.node.id);
          if (!p) return null;
          const pos = screen(
            (m.start + m.end) / 2 + p[line.axis] - m.node.pose[line.axis],
            m.cross,
          );
          return (
            <span
              key={m.node.id}
              aria-hidden="true"
              style={{
                position: "absolute",
                pointerEvents: "none",
                left: pos.x,
                top: pos.y,
                transform: "translate(-50%,-50%)",
                height: p.h * camera.zoom,
                width: p.w * camera.zoom,
                outline: `1px dashed ${color["focus.ring"]}`,
              }}
            />
          );
        })}
      {controls.map((c) => {
        const dot = c.kind === "reorder",
          pos = screen(c.along, c.cross);
        const length = size["selection.handleHit"],
          thin = size["selection.outline"],
          diameter = size["selection.handle"];
        return (
          <button
            key={c.kind + String(c.index)}
            type="button"
            aria-label={(dot ? "Reorder object " : "Adjust gap ") + String(c.index + 1)}
            style={{
              position: "absolute",
              left: pos.x,
              top: pos.y,
              transform: "translate(-50%,-50%)",
              height: dot ? diameter + size.space["1"] : length,
              width: dot ? diameter + size.space["1"] : length,
              border: 0,
              padding: 0,
              background: "transparent",
              display: "grid",
              placeItems: "center",
              touchAction: "none",
              cursor: dot ? "grab" : line.axis === "x" ? "ew-resize" : "ns-resize",
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              if (dot && e.shiftKey) {
                const member = line.members[c.index];
                if (member)
                  editor.execute(
                    "core.select.set",
                    { ids: ids.filter((id) => id !== member.node.id) },
                    "host",
                  );
                return;
              }
              e.preventDefault();
              e.currentTarget.focus({ preventScroll: true });
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag({
                kind: c.kind,
                index: c.index,
                x: e.clientX,
                y: e.clientY,
                delta: 0,
                pointer: e.pointerId,
                reorderStarted: false,
              });
            }}
            onPointerMove={(e) => {
              if (drag?.pointer !== e.pointerId) return;
              const step = localVector(nodes, first.node.parentId, {
                x: e.clientX - drag.x,
                y: e.clientY - drag.y,
              });
              if (!drag.reorderStarted && dot) {
                if (Math.max(Math.abs(step.x), Math.abs(step.y)) < size.space["1"]) return;
                if (Math.abs(step[line.axis === "x" ? "y" : "x"]) > Math.abs(step[line.axis])) {
                  const stage =
                    e.currentTarget.parentElement?.querySelector<HTMLElement>(
                      "[data-blanco-stage]",
                    );
                  if (!stage) return;
                  // Transfer capture to the stage, replaying the original press for the Select tool.
                  const init = {
                    pointerId: e.pointerId,
                    pointerType: e.pointerType,
                    buttons: e.buttons,
                    altKey: e.altKey,
                    shiftKey: e.shiftKey,
                    ctrlKey: e.ctrlKey,
                    metaKey: e.metaKey,
                    bubbles: true,
                    cancelable: true,
                  };
                  stage.dispatchEvent(
                    new PointerEvent("pointerdown", { ...init, clientX: drag.x, clientY: drag.y }),
                  );
                  stage.dispatchEvent(
                    new PointerEvent("pointermove", {
                      ...init,
                      clientX: e.clientX,
                      clientY: e.clientY,
                    }),
                  );
                  setDrag(null);
                  return;
                }
              }
              setDrag({ ...drag, delta: delta(e, drag), reorderStarted: true });
            }}
            onPointerUp={(e) => {
              if (drag?.pointer !== e.pointerId) return;
              const distance = delta(e, drag);
              setDrag(null);
              if (!distance) return;
              const { gap, move } = change({ ...drag, delta: distance });
              const result = editor.execute(
                "core.arrange.tidy",
                { ids: [...ids], gap, ...(move ? { moveId: move.id, index: move.index } : {}) },
                "host",
              );
              if (!result.ok) onProblem?.(result.problem);
            }}
            onDoubleClick={(e) => {
              if (!dot) return;
              e.currentTarget.parentElement
                ?.querySelector("[data-blanco-stage]")
                ?.dispatchEvent(
                  new MouseEvent("dblclick", {
                    bubbles: true,
                    clientX: e.clientX,
                    clientY: e.clientY,
                  }),
                );
            }}
            onLostPointerCapture={() => {
              setDrag(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setDrag(null);
                return;
              }
              const step =
                e.key === (line.axis === "x" ? "ArrowRight" : "ArrowDown")
                  ? 1
                  : e.key === (line.axis === "x" ? "ArrowLeft" : "ArrowUp")
                    ? -1
                    : 0;
              if (!step) return;
              e.preventDefault();
              e.stopPropagation();
              const m = line.members[c.index];
              if (!m) return;
              editor.execute(
                "core.arrange.tidy",
                {
                  ids: [...ids],
                  gap: dot ? line.gap : Math.max(0, line.gap + step),
                  ...(dot
                    ? {
                        moveId: m.node.id,
                        index: Math.min(line.members.length - 1, Math.max(0, c.index + step)),
                      }
                    : {}),
                },
                "keyboard",
              );
            }}
          >
            <span
              style={{
                height: dot ? diameter : line.axis === "x" ? length : thin,
                width: dot ? diameter : line.axis === "x" ? thin : length,
                background: color["action.primary"],
                borderRadius: dot ? "50%" : undefined,
              }}
            />
          </button>
        );
      })}
    </>
  );
}
