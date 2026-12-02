import { ChevronLeft } from "lucide-react";
import { Button, Icon } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";
import { AttributionLine } from "./change-attribution";
import { useBoardContext } from "./board-provider";
import type { Editor } from "@blanco/editor";
import { applyTransform, worldToScreen } from "@blanco/geometry";
import type { Id, SceneEdge, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { connectionName } from "./connection-inspector";
import { CopyDraftText } from "./drafts";
import { InspectorContent } from "./panels";
import { nodeTransform } from "./phone-geometry";
import type { PhoneInteraction } from "./phone-interaction";

function scrollField(root: HTMLElement): void {
  const active = root.ownerDocument.activeElement;
  const body = root.querySelector<HTMLElement>(".blanco-phone-body");
  if (
    !(active instanceof HTMLElement) ||
    !body?.contains(active) ||
    !active.matches("input, textarea, select")
  )
    return;
  const frame = body.getBoundingClientRect();
  const field = active.getBoundingClientRect();
  const label = active.closest("label")?.getBoundingClientRect();
  const target = label && label.height <= frame.height ? label : field;
  if (target.bottom > frame.bottom) body.scrollTop += target.bottom - frame.bottom;
  if (target.top < frame.top) body.scrollTop += target.top - frame.top;
}

export function PhoneSheet({
  container,
  phone,
  editor,
  target,
  node,
  edge,
  keyboard,
  viewportHeight,
  hidden,
  restoreFocus,
}: {
  readonly container: RefObject<HTMLDivElement | null>;
  readonly phone: PhoneInteraction;
  readonly editor: Editor;
  readonly target: Id;
  readonly node: SceneNode | undefined;
  readonly edge: SceneEdge | undefined;
  readonly keyboard: boolean;
  readonly viewportHeight: number;
  readonly hidden: boolean;
  readonly restoreFocus: () => void;
}): ReactNode {
  const { attribution } = useBoardContext();
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const previousName = useRef(target);
  const draft = useRef<string | null>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const start = useRef<number | null>(null);
  const swiped = useRef(false);
  const { sheet, focusText, editingSticky } = phone.read();
  const name = node
    ? (editor.shape(node.type)?.accessibleName(node) ?? node.type)
    : edge
      ? connectionName(edge)
      : previousName.current;
  useLayoutEffect(() => {
    if (node || edge) previousName.current = name;
  }, [name, node, edge]);
  useLayoutEffect(() => {
    if (hidden || sheet === "closed") return;
    const root = dialog;
    if (!root) return;
    if (focusText) {
      const field = root.querySelector<HTMLElement>("textarea, input:not([type='number'])");
      field?.focus({ preventScroll: true });
      phone.update({ focusText: false });
    } else if (!root.contains(document.activeElement)) {
      title.current?.focus({ preventScroll: true });
    }
    // Opening changes the usable viewport. Keep the inspected object's centre above the sheet.
    const stage = root.closest("[data-blanco-board]")?.querySelector("[data-blanco-stage]");
    const { nodes } = editor.session.snapshot().scene;
    const selected = nodes.find((candidate) => candidate.id === target);
    if (!stage || !selected || keyboard) return;
    const stageTop = stage.getBoundingClientRect().top;
    const bottom = root.getBoundingClientRect().top - stageTop - size.space["4"];
    const world = applyTransform(nodeTransform(nodes, target), {
      x: selected.pose.w / 2,
      y: selected.pose.h / 2,
    });
    const centre = worldToScreen(editor.view().camera, world);
    if (bottom > size["header.height"] && centre.y > bottom)
      editor.execute("core.view.pan", { dx: 0, dy: bottom - centre.y }, "touch");
  }, [dialog, editor, focusText, hidden, keyboard, phone, sheet, target]);
  useLayoutEffect(() => {
    if (dialog && keyboard) scrollField(dialog);
  }, [dialog, keyboard, viewportHeight]);
  const back = (): void => {
    phone.back();
    if (phone.read().sheet === "closed") restoreFocus();
  };
  return (
    <Dialog
      container={container}
      open={!hidden && sheet !== "closed"}
      modal={false}
      onEscapeKeyDown={(event) => {
        event.preventDefault();
        const board = container.current?.closest("[data-blanco-board]");
        if (
          !event.isComposing &&
          event.target instanceof Element &&
          event.target.closest("[data-blanco-board]") === board
        )
          back();
      }}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
      }}
    >
      <section
        ref={setDialog}
        className="blanco-phone-sheet"
        data-height={sheet}
        data-editing-sticky={editingSticky || undefined}
        onFocusCapture={() => {
          if (dialog && keyboard) scrollField(dialog);
        }}
        onInputCapture={(event) => {
          const field = event.target;
          if (
            field instanceof HTMLTextAreaElement ||
            (field instanceof HTMLInputElement && /^(text|search)$/.test(field.type))
          )
            draft.current = field.value;
        }}
      >
        <button
          type="button"
          className="blanco-phone-handle"
          aria-label={sheet === "full" ? "Collapse sheet" : "Expand sheet"}
          onPointerDown={(event) => {
            start.current = event.clientY;
            swiped.current = false;
            if (event.nativeEvent.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerUp={(event) => {
            const initial = start.current;
            start.current = null;
            if (initial === null) return;
            const delta = event.clientY - initial;
            if (Math.abs(delta) < size["target.min"]) return;
            swiped.current = true;
            if (delta > 0) back();
            else phone.update({ sheet: sheet === "peek" ? "half" : "full" });
          }}
          onPointerCancel={() => {
            start.current = null;
          }}
          onClick={(event) => {
            if (event.detail > 0 && swiped.current) return;
            if (sheet === "full") back();
            else phone.update({ sheet: sheet === "peek" ? "half" : "full" });
          }}
        >
          <span aria-hidden="true" />
        </button>
        <header className="blanco-phone-sheet-title">
          <Button variant="ghost" className="blanco-phone-back" aria-label="Back" onClick={back}>
            <Icon icon={ChevronLeft} />
          </Button>
          <DialogTitle>
            <h2 ref={title} tabIndex={-1}>
              {name}
            </h2>
          </DialogTitle>
        </header>
        {node && <AttributionLine editor={editor} nodes={[node]} store={attribution} />}
        <div className="blanco-phone-body" hidden={sheet === "peek" && !keyboard}>
          <InspectorContent
            selection={[target]}
            surface="sheet"
            missingContent={
              node || edge ? undefined : (
                <div className="blanco-phone-menu">
                  <strong>Deleted</strong>
                  {draft.current !== null && (
                    <>
                      <textarea
                        ref={preview}
                        aria-label="Draft text"
                        readOnly
                        value={draft.current}
                      />
                      <CopyDraftText
                        read={() => draft.current ?? ""}
                        select={() => preview.current?.select()}
                      />
                    </>
                  )}
                </div>
              )
            }
          />
        </div>
        <footer>
          {editingSticky && <span>Editing sticky</span>}
          <Button
            variant="primary"
            onClick={() => {
              phone.close();
              restoreFocus();
            }}
          >
            Done
          </Button>
        </footer>
      </section>
    </Dialog>
  );
}
