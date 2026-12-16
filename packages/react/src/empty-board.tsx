import { useCallback, useRef, useSyncExternalStore, type ReactNode } from "react";
import { screenToWorld } from "@blanco/geometry";
import { color, size, type as typography } from "@blanco/theme";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { EDIT_TEXT_ID } from "./canvas-editing";
import type { EmptyBoardProps } from "./contracts";
import { usePhoneLayout } from "./phone-layout";
import { Button, Icon } from "./ui/button";
import { LayoutGrid, Square, StickyNote } from "lucide-react";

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
[data-blanco-board]:has(.blanco-dock [aria-expanded="true"], .blanco-phone-menu, .blanco-phone-sheet, .blanco-ui-dialog) .blanco-empty { display: none; }
.blanco-empty-prompt {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${String(size.space["3"])}px;
  max-inline-size: min(32rem, 100%);
  color: ${color["text.primary"]};
  pointer-events: auto;
  text-align: center;
}
.blanco-empty-hint {
  margin: 0;
  color: ${color["text.secondary"]};
  font-size: ${String(typography.body.size)}px;
  font-weight: ${String(typography.body.weight)};
  line-height: ${String(typography.body.lineHeight)};
}
.blanco-empty-choices {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${String(size.space["2"])}px;
}
.blanco-empty-chip {
  min-block-size: ${String(size["target.chip"])}px;
  border-radius: ${String(size.radius.pill)}px;
  padding-inline: ${String(size.space["3"])}px;
}
.blanco-empty-chip[data-variant="ghost"] {
  color: ${color["text.secondary"]};
}
.blanco-empty-chip[data-variant="ghost"] .blanco-ui-icon {
  color: inherit;
}
.blanco-empty-chip[data-variant="primary"] {
  background: ${color["action.primary"]};
  color: ${color["text.onPrimary"]};
}
[data-blanco-phone] .blanco-empty {
  padding-block-start: calc(${String(size["header.height"] + size.space["2"] + size.space["4"])}px + env(safe-area-inset-top, 0px));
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
    else if (phoneLayout) phone.create("core.rect", stageElement(), false);
    else createAt("core.rect");
  };
  return (
    <section
      ref={root}
      className={["blanco-empty", className].filter(Boolean).join(" ")}
      aria-label="Empty board"
    >
      <style>{emptyCss}</style>
      <div className="blanco-empty-prompt">
        <p className="blanco-empty-hint">Start with a sticky, or pick an example.</p>
        <div className="blanco-empty-choices" role="group" aria-label="Empty board choices">
          <Button
            className="blanco-empty-chip"
            variant="primary"
            disabled={!writable}
            onClick={addSticky}
          >
            <Icon icon={StickyNote} />
            Add a sticky
          </Button>
          <Button
            className="blanco-empty-chip"
            variant="ghost"
            disabled={!writable}
            onClick={addObject}
          >
            <Icon icon={Square} />
            Add object
          </Button>
          {onChooseExample && (
            <Button className="blanco-empty-chip" variant="ghost" onClick={onChooseExample}>
              <Icon icon={LayoutGrid} />
              Choose example
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
