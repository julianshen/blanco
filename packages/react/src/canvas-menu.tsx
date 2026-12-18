import { searchTargetCenter, type Editor } from "@blanco/editor";
import { clientToWorld } from "@blanco/geometry";
import { createSceneIndex, hitTest } from "@blanco/konva";
import { color, size } from "@blanco/theme";
import type { Point } from "@blanco/model";
import type { ReactNode } from "react";
import { Menu, MenuItem } from "./ui/menu";
import { Button } from "./ui/button";
import type { PaletteEntry } from "./palette-ranking";

export function canvasTarget(
  editor: Editor,
  stage: HTMLElement,
  client: Point,
): string | undefined {
  const rect = stage.getBoundingClientRect();
  const camera = editor.view().camera;
  const world = clientToWorld(camera, client, { x: rect.x, y: rect.y });
  if (!world.ok) return;
  const lookup = (type: string) => editor.shape(type);
  const index = createSceneIndex(lookup);
  try {
    const scene = editor.session.snapshot().scene;
    index.update(scene);
    return hitTest({
      scene,
      index,
      lookup,
      world: world.value,
      zoom: camera.zoom,
      selection: editor.view().selection,
      toleranceCss: size["hitTolerance.mouse"],
    })[0];
  } finally {
    index.dispose();
  }
}
export function menuAnchor(editor: Editor, stage: HTMLElement): Point {
  const rect = stage.getBoundingClientRect(),
    view = editor.view(),
    id = view.selection[0];
  const world =
    id && searchTargetCenter(editor.session.snapshot().scene, id, (t) => editor.shape(t));
  return world
    ? {
        x: rect.x + world.x * view.camera.zoom + view.camera.offsetX,
        y: rect.y + world.y * view.camera.zoom + view.camera.offsetY,
      }
    : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}
export function CanvasMenu({
  point,
  entries,
  close,
  stage,
}: {
  readonly point: Point;
  readonly entries: readonly PaletteEntry[];
  readonly close: () => void;
  readonly stage: HTMLElement;
}): ReactNode {
  return (
    <Menu
      label="Canvas actions"
      open
      placement="pointer"
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        // Deferred cleanup can run after another menu has taken focus.
        const { activeElement, body } = stage.ownerDocument;
        if (
          !activeElement ||
          activeElement === body ||
          (e.target instanceof Element && e.target.contains(activeElement))
        )
          stage.focus({ preventScroll: true });
      }}
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label="Canvas actions"
          style={{
            position: "fixed",
            left: point.x,
            top: point.y,
            width: 0,
            height: 0,
            padding: 0,
            border: 0,
            pointerEvents: "none",
          }}
        />
      }
    >
      {entries
        .filter((e) => e.available)
        .map((e) => (
          <MenuItem
            key={e.label}
            onSelect={() => {
              e.run?.();
            }}
          >
            <Button
              variant="ghost"
              style={{
                display: "flex",
                width: "100%",
                justifyContent: "space-between",
                gap: size.space["4"],
              }}
            >
              {e.label}
              {e.shortcut && (
                <kbd style={{ marginInlineStart: "auto", color: color["text.secondary"] }}>
                  {e.shortcut}
                </kbd>
              )}
            </Button>
          </MenuItem>
        ))}
    </Menu>
  );
}
