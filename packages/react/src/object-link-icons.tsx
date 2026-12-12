import { useLayoutEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { Link as LinkIcon } from "lucide-react";
import { color, size } from "@blanco/theme";
import type { Camera, Editor } from "@blanco/editor";
import { createSceneIndex } from "@blanco/konva";
import { applyTransform } from "@blanco/geometry";
import type { Scene } from "@blanco/model";
import { nodeLink, linkDestination, openObjectLink } from "./object-links";
import { useNotify } from "./notify";
import { Tooltip } from "./ui/tooltip";

export function ObjectLinkIcons({
  editor,
  scene,
  camera,
  stage,
  phone,
}: {
  editor: Editor;
  scene: Scene;
  camera: Camera;
  stage: RefObject<HTMLDivElement | null>;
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
    const index = createSceneIndex((type) => editor.shape(type));
    index.update(scene);
    try {
      return linked.flatMap(({ node, link }) => {
        const r = index.get(node.id);
        if (r?.kind !== "node") return [];
        const target = link.kind === "node" ? index.get(link.id) : null;
        const label = linkDestination(
          editor,
          link,
          target?.kind === "node" ? target.node : undefined,
        );
        return [{ node, label, point: applyTransform(r.world, { x: node.pose.w, y: 0 }) }];
      });
    } finally {
      index.dispose();
    }
  }, [scene, editor]);
  const hit = phone ? size["target.min"] : size["target.chip"];
  const glyph = size["icon.size"];
  return (
    <>
      {links.map(({ node, label, point }) => {
        if (phone && Math.min(node.pose.w, node.pose.h) * camera.zoom < 2 * hit) return null;
        const x = point.x * camera.zoom + camera.offsetX,
          y = point.y * camera.zoom + camera.offsetY;
        if (x < 0 || y + hit < 0 || x - hit > viewport.w || y > viewport.h) return null;
        return (
          <Tooltip key={node.id} label={label}>
            <button
              type="button"
              tabIndex={-1}
              data-blanco-link-icon={node.id}
              aria-label="Open link"
              title={label}
              style={{
                position: "absolute",
                left: x - hit,
                top: y,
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
