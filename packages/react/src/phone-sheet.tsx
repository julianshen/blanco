import { ChevronLeft, X } from "lucide-react";
import { Button, Icon, IconButton } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";
import { AttributionLine } from "./change-attribution";
import { useBoardContext } from "./board-provider";
import type { Editor } from "@blanco/editor";
import { useCreationReveal } from "./phone-workspace";
import { revealWorkspace } from "./workspace-camera";
import type { Id, SceneEdge, SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { connectionName } from "./connection-inspector";
import { CopyDraftText } from "./drafts";
import { InspectorContent } from "./panels";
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
  const { sheet, focusText, editingSticky, createdTarget, creationCamera } = phone.read();
  const creating = createdTarget === target && !hidden && sheet !== "closed";
  useCreationReveal(editor, creating ? dialog : null, node?.id, phone);
  const [editingField, setEditingField] = useState(false);
  const editing = sheet === "full" || (sheet === "half" && (keyboard || editingField));
  const shortEditor = editing && viewportHeight < size["sheet.shortHeight"];
  const sectionTitle = node?.type === "core.section";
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
      const field = root.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        "textarea, input:not([type='number'])",
      );
      field?.focus({ preventScroll: true });
      if (sectionTitle) field?.select();
      phone.update({ focusText: false });
    } else if (!root.contains(document.activeElement)) {
      title.current?.focus({ preventScroll: true });
    }
    if (!creating && creationCamera !== "held" && !keyboard && target)
      revealWorkspace(editor, root, target);
  }, [
    creating,
    creationCamera,
    dialog,
    editor,
    focusText,
    hidden,
    keyboard,
    phone,
    sectionTitle,
    sheet,
    target,
  ]);
  useLayoutEffect(() => {
    if (dialog && (keyboard || shortEditor)) scrollField(dialog);
  }, [dialog, keyboard, shortEditor, viewportHeight]);
  const back = (): void => {
    setEditingField(false);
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
        data-short-editor={shortEditor || undefined}
        data-height={sheet}
        data-editing-sticky={editingSticky || undefined}
        onFocusCapture={(event) => {
          if (event.target.matches("input, textarea, select, [contenteditable='true']"))
            setEditingField(true);
          if (dialog && (keyboard || shortEditor)) scrollField(dialog);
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
          <IconButton
            name="Close inspector"
            icon={X}
            onClick={() => {
              phone.update({ inspectorMode: "closed" });
              phone.close();
              restoreFocus();
            }}
          />
        </header>
        {node && <AttributionLine editor={editor} nodes={[node]} store={attribution} />}
        <div className="blanco-phone-body" hidden={sheet === "peek"}>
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
