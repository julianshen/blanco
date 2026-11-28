import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, SceneNode } from "@blanco/model";
import { color, size } from "@blanco/theme";
import {
  BOARD,
  CARD,
  COLUMN,
  MOVE,
  canEdit,
  children,
  moveInput,
  stringProp,
  unchangedPlacement,
  type Destination,
} from "./kanban-data";
import { useScene, useView } from "./scene-hooks";
import { controlsCss } from "./styles";
import { ColumnHeader, KanbanBoardView, KanbanCardView } from "./views";

interface Gesture {
  readonly pointerId: number;
  readonly source: SceneNode & { readonly parentId: Id };
  readonly handle: HTMLButtonElement;
  readonly x: number;
  readonly y: number;
  dragging: boolean;
}

function insertion(
  root: HTMLElement,
  point: Pick<PointerEvent, "clientX" | "clientY">,
  cardId: Id,
): Destination | null {
  const column = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-kanban-column]");
  const columnId = column?.dataset["kanbanColumn"];
  if (!column || !columnId || !root.contains(column)) return null;
  const cards = column.querySelectorAll<HTMLElement>("[data-kanban-card]");
  const before = [...cards].find((card) => {
    if (card.dataset["kanbanCard"] === cardId) return false;
    const rect = card.getBoundingClientRect();
    return point.clientY < rect.top + rect.height / 2;
  })?.dataset["kanbanCard"];
  return { columnId, position: before ? { at: "before", id: before } : { at: "last" } };
}

function InsertionLine(): ReactNode {
  return (
    <span
      aria-hidden="true"
      data-kanban-insertion=""
      style={{
        position: "absolute",
        insetInline: 0,
        top: -(size.space["1"] / 2),
        height: size.space["1"] / 2,
        borderRadius: size.radius.pill,
        background: color["action.primary"],
        pointerEvents: "none",
      }}
    />
  );
}

/** [draft] Ordered React board surface for hosts without a canvas PaintPort. */
export function KanbanBoardSurface({
  editor,
  boardId,
}: {
  readonly editor: Editor;
  readonly boardId: Id;
}): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<Destination | null>(null);
  const [problem, setProblem] = useState("");
  const board = scene.nodes.find((node) => node.id === boardId && node.type === BOARD);
  const select = (id: Id): void => {
    editor.execute("core.select.set", { ids: [id] }, "host");
  };
  const stop = (): Gesture | null => {
    const active = gesture.current;
    gesture.current = null;
    setPreview(null);
    if (active?.handle.hasPointerCapture(active.pointerId))
      active.handle.releasePointerCapture(active.pointerId);
    return active;
  };

  useEffect(() => {
    const active = gesture.current;
    if (
      active &&
      !scene.nodes.some(
        (node) => node.id === active.source.id && node.parentId === active.source.parentId,
      )
    ) {
      stop();
    }
  }, [scene]);

  const onMove = (event: PointerEvent): void => {
    const active = gesture.current;
    if (active?.pointerId !== event.pointerId || !root.current) return;
    if (!active.dragging) {
      if (
        Math.hypot(event.clientX - active.x, event.clientY - active.y) < size["hitTolerance.mouse"]
      )
        return;
      active.dragging = true;
    }
    const destination = insertion(root.current, event, active.source.id);
    setPreview(destination);
  };
  const onRelease = (event: PointerEvent): void => {
    if (gesture.current?.pointerId !== event.pointerId) return;
    const active = stop();
    if (!active?.dragging || !root.current || !canEdit(editor, active.source.id)) return;
    const live = editor.session.snapshot().scene;
    const source = live.nodes.find((node) => node.id === active.source.id);
    const destination = insertion(root.current, event, active.source.id);
    if (
      source?.parentId !== active.source.parentId ||
      !destination ||
      unchangedPlacement(live, source, destination)
    )
      return;
    const result = editor.execute(MOVE, moveInput(source.id, destination), "host");
    if (!result.ok) setProblem(result.problem.message);
    else {
      setProblem("");
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) setProblem(settled.problem.message);
      });
    }
  };
  const onDown = (event: PointerEvent<HTMLButtonElement>, card: SceneNode): void => {
    if (
      card.parentId === null ||
      event.button !== 0 ||
      event.pointerType === "touch" ||
      gesture.current ||
      !canEdit(editor, card.id)
    )
      return;
    select(card.id);
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    gesture.current = {
      pointerId: event.pointerId,
      source: { ...card, parentId: card.parentId },
      handle,
      x: event.clientX,
      y: event.clientY,
      dragging: false,
    };
  };
  const cancelPointer = (event: PointerEvent): void => {
    if (gesture.current?.pointerId === event.pointerId) stop();
  };

  if (!board) return null;
  return (
    <div
      className="blanco-kanban-board"
      ref={root}
      onPointerMove={onMove}
      onPointerUp={onRelease}
      onPointerCancel={cancelPointer}
      onLostPointerCapture={cancelPointer}
      onKeyDown={(event) => {
        if (event.key === "Escape" && gesture.current) {
          event.preventDefault();
          stop();
        }
      }}
      style={{ display: "grid", gap: size.space["3"], color: color["text.primary"] }}
    >
      <style>{controlsCss}</style>
      <KanbanBoardView node={board} selected={false} editing={false} zoom={1} />
      <div
        style={{ display: "flex", gap: size.space["2"], overflowX: "auto", alignItems: "stretch" }}
      >
        {children(scene, board.id, COLUMN).map((column) => {
          const cards = children(scene, column.id, CARD);
          const drop = preview?.columnId === column.id ? preview.position : null;
          return (
            <section
              key={column.id}
              aria-label={column.texts["title"]}
              data-kanban-column={column.id}
              style={{
                display: "flex",
                flexDirection: "column",
                flex: "1 0 0",
                minWidth: size["target.min"] * 3,
                minHeight: size["target.min"] * 4,
                background: color["surface.sunken"],
                borderRadius: size.radius.md,
              }}
            >
              <ColumnHeader node={column} count={cards.length} />
              <div
                role="list"
                style={{ display: "grid", padding: size.space["2"], gap: size.space["2"] }}
              >
                {cards.map((card) => {
                  const selected = selection.includes(card.id);
                  const task = stringProp(card, "taskId");
                  return (
                    <div
                      key={card.id}
                      role="listitem"
                      data-kanban-card={card.id}
                      style={{ position: "relative" }}
                    >
                      {drop?.at === "before" && "id" in drop && drop.id === card.id && (
                        <InsertionLine />
                      )}
                      <button
                        type="button"
                        aria-label={[task, card.texts["title"]].filter(Boolean).join(" ")}
                        aria-pressed={selected}
                        onPointerDown={(event) => {
                          onDown(event, card);
                        }}
                        onClick={() => {
                          select(card.id);
                        }}
                        style={{
                          textAlign: "start",
                          width: "100%",
                          minHeight: size["target.min"],
                          borderRadius: size.radius.sm,
                          padding: size.space["2"],
                          border: `${String(size.space["1"] / 4)}px solid ${selected ? color["focus.ring"] : color["border.default"]}`,
                          color: color["text.primary"],
                          background: color["surface.panel"],
                          font: "inherit",
                          userSelect: "none",
                          cursor: "grab",
                        }}
                      >
                        <KanbanCardView node={card} selected={selected} editing={false} zoom={1} />
                      </button>
                    </div>
                  );
                })}
                {drop?.at === "last" && (
                  <div aria-hidden="true" style={{ position: "relative" }}>
                    <InsertionLine />
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {problem}
        </div>
      )}
    </div>
  );
}
