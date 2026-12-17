import type { Editor } from "@blanco/editor";
import { screenToWorld } from "@blanco/geometry";
import type { Point } from "@blanco/model";
import { PHONE_TOOL, type PhoneInteraction } from "./phone-interaction";

function measure(points: ReadonlyMap<number, Point>) {
  const [a, b] = points.values();
  return a && b
    ? { centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, span: Math.hypot(a.x - b.x, a.y - b.y) }
    : null;
}

/** Let the stage handle single pointers. Capture the additional touches before its listeners. */
export function bindPhoneTouches(
  element: HTMLElement,
  editor: Editor,
  phone: PhoneInteraction,
): () => void {
  const points = new Map<number, Point>();
  let navigating = false;
  const local = (event: PointerEvent): Point => {
    const rect = element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const down = (event: PointerEvent): void => {
    if (event.pointerType !== "touch") return;
    points.set(event.pointerId, local(event));
    if (points.size < 2) return;
    navigating = true;
    phone.setMulti(true);
    if (editor.view().tool !== PHONE_TOOL) {
      const world = screenToWorld(editor.view().camera, local(event));
      if (world.ok)
        editor.pointer("cancel", {
          world: world.value,
          pointerType: "touch",
          buttons: 0,
          targets: [],
          modifiers: { shift: false, alt: false, meta: false },
        });
    }
    element.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent): void => {
    if (!points.has(event.pointerId)) return;
    if (navigating) event.stopImmediatePropagation();
    const before = measure(points);
    points.set(event.pointerId, local(event));
    const next = measure(points);
    if (!before || !next) return;
    if (
      before.centre.x === next.centre.x &&
      before.centre.y === next.centre.y &&
      before.span === next.span
    )
      return;
    phone.preserveCameraOnPan();
    if (before.span > 0 && next.span > 0 && before.span !== next.span) {
      editor.execute(
        "core.view.zoom",
        { factor: next.span / before.span, at: { ...before.centre } },
        "touch",
      );
    }
    editor.execute(
      "core.view.pan",
      { dx: next.centre.x - before.centre.x, dy: next.centre.y - before.centre.y },
      "touch",
    );
  };
  const end = (event: PointerEvent): void => {
    points.delete(event.pointerId);
    if (!points.size) {
      navigating = false;
      phone.setMulti(false);
    }
  };
  element.addEventListener("pointerdown", down, true);
  element.addEventListener("pointermove", move, true);
  element.addEventListener("pointerup", end, true);
  element.addEventListener("pointercancel", end, true);
  element.addEventListener("lostpointercapture", end, true);
  return () => {
    element.removeEventListener("pointerdown", down, true);
    element.removeEventListener("pointermove", move, true);
    element.removeEventListener("pointerup", end, true);
    element.removeEventListener("pointercancel", end, true);
    element.removeEventListener("lostpointercapture", end, true);
    phone.setMulti(false);
  };
}
