import { useSyncExternalStore, type ReactNode } from "react";
import { color, size } from "@blanco/theme";
import type { Camera } from "@blanco/editor";
import type { SceneNode } from "@blanco/model";
import { useBoardContext } from "./board-provider";
import { editableNode } from "./canvas-editing";
import { phoneCorners, phoneHandleSize } from "./phone-resize";

export function PhoneResizeHandles({
  nodes,
  node,
  camera,
}: {
  nodes: readonly SceneNode[];
  node: SceneNode;
  camera: Camera;
}): ReactNode {
  const { phone } = useBoardContext();
  const state = useSyncExternalStore(phone.subscribe, phone.read, phone.read);
  if (
    state.mode !== "select" ||
    (state.sheet !== "closed" && state.createdTarget !== node.id) ||
    state.menu ||
    !editableNode(nodes, node.id)
  )
    return null;
  return phoneCorners(nodes, node, camera).map((h) => (
    <span
      key={h.id}
      aria-hidden="true"
      data-blanco-phone-handle={h.id}
      style={{
        position: "absolute",
        pointerEvents: "none",
        left: h.x - phoneHandleSize / 2,
        top: h.y - phoneHandleSize / 2,
        width: phoneHandleSize,
        height: phoneHandleSize,
        display: "grid",
        placeItems: "center",
      }}
    >
      <span
        style={{
          width: size["phone.resizeHandleGlyph"],
          height: size["phone.resizeHandleGlyph"],
          background: color["surface.panel"],
          border: `${String(size["selection.outline"])}px solid ${color["action.primary"]}`,
          boxSizing: "border-box",
        }}
      />
    </span>
  ));
}
