import { useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { Link as LinkIcon } from "lucide-react";
import { color, size } from "@blanco/theme";
import { worldTransformOfNode, type Camera, type Editor } from "@blanco/editor";
import { applyTransform, poseCorners } from "@blanco/geometry";
import type { Scene } from "@blanco/model";
import { nodeLink, linkDestination, openObjectLink } from "./object-links";
import { useNotify } from "./notify";
import { phoneLinkClearance } from "./phone-resize";
import { Tooltip } from "./ui/tooltip";

export function ObjectLinkIcons({
  editor,
  scene,
  camera,
  stage,
  selectedId,
  phone,
}: {
  editor: Editor;
  scene: Scene;
  camera: Camera;
  stage: RefObject<HTMLDivElement | null>;
  selectedId?: string | undefined;
  phone: boolean;
}): ReactNode {
  const notify = useNotify();
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      setViewport((old) => (old.w === w && old.h === h ? old : { w, h }));
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [stage]);
  const links = useMemo(() => {
    const linked = scene.nodes.flatMap((node) => {
      const link = nodeLink(node);
      return link ? [{ node, link }] : [];
    });
    if (!linked.length) return [];
    const byId = new Map(scene.nodes.map((node) => [node.id, node]));
    return linked.map(({ node, link }) => {
      const parentWorld = worldTransformOfNode(scene, node, byId);
      const corners = poseCorners(node.pose).map((point) => applyTransform(parentWorld, point));
      const target = link.kind === "node" ? byId.get(link.id) : undefined;
      return {
        node,
        label: linkDestination(editor, link, target),
        point: { x: Math.max(...corners.map((p) => p.x)), y: Math.min(...corners.map((p) => p.y)) },
      };
    });
  }, [scene, editor]);
  const hit = phone ? size["target.min"] : size["objectLink.hit"];
  const glyph = size["objectLink.glyph"];
  return (
    <>
      {links.map(({ node, label, point }) => {
        const clearance =
          node.id === selectedId
            ? phone
              ? phoneLinkClearance
              : size["selection.handleHit"] / 2 + size["objectLink.handleGap"]
            : 0;
        const x = point.x * camera.zoom + camera.offsetX + clearance,
          y = point.y * camera.zoom + camera.offsetY;
        if (x + hit < 0 || y < 0 || x > viewport.w || y - hit > viewport.h) return null;
        return (
          <Tooltip key={node.id} label={label}>
            <button
              type="button"
              tabIndex={-1}
              data-blanco-link-icon={node.id}
              className={node.id === selectedId ? "blanco-selected-link" : undefined}
              aria-label="Open link"
              title={label}
              style={{
                position: "absolute",
                left: x,
                top: y - hit,
                width: hit,
                height: hit,
                padding: 0,
                border: 0,
                background: "transparent",
                cursor: "pointer",
                display: "grid",
                placeItems: "center",
              }}
              onClick={(e) => {
                openObjectLink(editor, node.id, e.currentTarget, notify);
              }}
            >
              <span
                style={{
                  display: "grid",
                  placeItems: "center",
                  width: glyph + size.space["1"],
                  height: glyph + size.space["1"],
                  borderRadius: size.radius.md,
                  background: color["surface.panel"],
                  color: color["text.link"],
                }}
              >
                <LinkIcon aria-hidden size={glyph} />
              </span>
            </button>
          </Tooltip>
        );
      })}
    </>
  );
}
