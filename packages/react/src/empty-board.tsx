import { useCallback, useRef, useSyncExternalStore, type ReactNode } from "react";
import { screenToWorld } from "@blanco/geometry";
import { color, shadow, size } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { EDIT_TEXT_ID } from "./canvas-editing";
import type { EmptyBoardProps } from "./contracts";
import { usePhoneLayout } from "./phone-layout";
import { Button } from "./ui/button";

export type { EmptyBoardProps };

const emptyCss = `
.blanco-empty {
  position: absolute;
  z-index: 1;
  inset: 0;
  display: grid;
  align-items: start;
  justify-items: center;
  padding: ${String(size.space["4"])}px;
  padding-block-start: clamp(5rem, 18vh, 10rem);
  pointer-events: none;
}
.blanco-empty-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: ${String(size.space["2"])}px;
  box-sizing: border-box;
  inline-size: min(18rem, 100%);
  padding: ${String(size.space["3"])}px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
  color: ${color["text.primary"]};
  pointer-events: auto;
}
.blanco-empty-card .blanco-ui-button {
  justify-content: flex-start;
}
.blanco-empty-card .blanco-ui-button[data-empty-primary] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
}
[data-blanco-phone] .blanco-empty {
  padding-block-start: calc(${String(size["header.height"])}px + env(safe-area-inset-top, 0px) + ${String(size.space["4"])}px);
}
`;

/** Empty-board choices. "Add a sticky" is the first-contribution path. [R-28 G-34, product p4] */
export function EmptyBoard({
  className,
  onAddObject,
  onChooseExample,
}: EmptyBoardProps): ReactNode {
  const { editor, role, onProblem, phone } = useBoardContext();
  const phoneLayout = usePhoneLayout();
  const root = useRef<HTMLElement>(null);
  const session = editor.session;
  const scene = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    () => session.snapshot().scene,
  );
  const status = useSyncExternalStore(
    useCallback((listener) => session.subscribeStatus(listener), [session]),
    () => session.status().kind,
  );
  const phoneMode = useSyncExternalStore(
    useCallback((listener) => phone.subscribe(listener), [phone]),
    () => phone.read().mode,
  );
  if (scene.nodes.length > 0 || scene.edges.length > 0) return null;
  if (phoneLayout && phoneMode !== "select") return null;
  const writable =
    canWriteWithRole(role, undefined) &&
    status !== "read-only" &&
    status !== "opening" &&
    status !== "closed";
  const stageElement = (): HTMLElement | null =>
    root.current
      ?.closest("[data-blanco-board]")
      ?.querySelector<HTMLElement>("[data-blanco-stage]") ?? root.current;
  const createAt = (type: string): string | undefined => {
    const stage = stageElement();
    const defaults = editor.shape(type)?.defaults().pose;
    if (!stage || !defaults) return undefined;
    const centre = screenToWorld(editor.view().camera, {
      x: stage.clientWidth / 2,
      y: stage.clientHeight / 2,
    });
    if (!centre.ok) return undefined;
    const result = editor.execute(
      "core.node.create",
      {
        type,
        pose: { x: centre.value.x - defaults.w / 2, y: centre.value.y - defaults.h / 2 },
      },
      "menu",
    );
    if (!result.ok) {
      onProblem?.(result.problem);
      return undefined;
    }
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) onProblem?.(settled.problem);
    });
    return result.value.affected[0] ?? editor.view().selection[0];
  };
  const addSticky = (): void => {
    if (phoneLayout) {
      phone.create("core.sticky", stageElement());
      return;
    }
    const id = createAt("core.sticky");
    if (id) editor.execute(EDIT_TEXT_ID, id, "menu");
  };
  const addObject = (): void => {
    if (onAddObject) onAddObject();
    else createAt("core.rect");
  };
  return (
    <section
      ref={root}
      className={["blanco-empty", className].filter(Boolean).join(" ")}
      aria-label="Empty board"
    >
      <style>{emptyCss}</style>
      <div className="blanco-empty-card" role="group" aria-label="Empty board choices">
        <Button variant="secondary" disabled={!writable} onClick={addObject}>
          Add object
        </Button>
        <Button variant="primary" data-empty-primary="" disabled={!writable} onClick={addSticky}>
          Add a sticky
        </Button>
        {onChooseExample && (
          <Button variant="secondary" onClick={onChooseExample}>
            Choose example
          </Button>
        )}
      </div>
    </section>
  );
}
