import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { useFocusTargets, useGesture } from "@blanco/react";
import type { Id, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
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
import { createCardFocusRegistry, useKanbanFocus, type CardFocusRegistry } from "./focus-targets";
import { ColumnHeader, KanbanBoardView, KanbanCardMeta } from "./views";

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
  focusRegistry,
}: {
  readonly editor: Editor;
  readonly boardId: Id;
  readonly focusRegistry?: CardFocusRegistry;
}): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const root = useRef<HTMLDivElement>(null);
  const contextRegistry = useKanbanFocus();
  const focusTargets = useFocusTargets();
  const ownRegistry = useMemo(() => createCardFocusRegistry(), []);
  const activeRegistry = focusRegistry ?? contextRegistry ?? ownRegistry;
  useEffect(() => {
    if (focusRegistry || contextRegistry) return;
    return focusTargets?.register(editor, ownRegistry.focus);
  }, [contextRegistry, editor, focusRegistry, focusTargets, ownRegistry]);
  const [problem, setProblem] = useState("");
  const [listView, setListView] = useState(false);
  const board = scene.nodes.find((node) => node.id === boardId && node.type === BOARD);
  const select = (id: Id): void => {
    editor.execute("core.select.set", { ids: [id] }, "host");
  };
  const gesture = useGesture<{ readonly id: Id; readonly parentId: Id }, Destination>(editor, {
    captureOnStart: true,
    preview(source, event) {
      return root.current ? insertion(root.current, event, source.id) : null;
    },
    commit(dragged, event, live) {
      if (!root.current || !canEdit(editor, dragged.id)) return;
      const source = live.nodes.find(({ id }) => id === dragged.id);
      const destination = insertion(root.current, event, dragged.id);
      if (
        source?.parentId !== dragged.parentId ||
        !destination ||
        unchangedPlacement(live, source, destination)
      )
        return;
      const result = editor.execute(MOVE, moveInput(source.id, destination), "host");
      setProblem(result.ok ? "" : result.problem.message);
      if (result.ok)
        void result.value.receipt?.settled.then((settled) => {
          if (!settled.ok) setProblem(settled.problem.message);
        });
    },
  });
  const preview = gesture.preview;
  const onDown = (event: PointerEvent<HTMLButtonElement>, card: SceneNode): void => {
    if (card.parentId === null || event.pointerType === "touch" || !canEdit(editor, card.id))
      return;
    if (gesture.start(event, { id: card.id, parentId: card.parentId })) select(card.id);
  };

  if (!board) return null;
  const columns = children(scene, board.id, COLUMN);
  return (
    <div
      className="blanco-kanban-board"
      ref={root}
      {...gesture.handlers}
      style={{ display: "grid", gap: size.space["3"], color: color["text.primary"] }}
    >
      <style>{controlsCss}</style>
      <KanbanBoardView node={board} selected={false} editing={false} zoom={1} />
      <button
        type="button"
        onClick={() => {
          setListView(!listView);
        }}
        style={{
          justifySelf: "start",
          minHeight: size["target.desktop"],
          paddingInline: size.space["3"],
          border: `1px solid ${color["border.strong"]}`,
          borderRadius: size.radius.md,
          background: color["surface.panel"],
          color: color["text.primary"],
          font: "inherit",
          cursor: "pointer",
        }}
      >
        {listView ? "Board view" : "List view"}
      </button>
      {listView ? (
        <table aria-label="Cards by status">
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Title</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {columns.flatMap((column) =>
              children(scene, column.id, CARD).map((card) => (
                <tr key={card.id}>
                  <td>{stringProp(card, "taskId")}</td>
                  <td>
                    <button
                      ref={(button) =>
                        button ? activeRegistry.register(card.id, button) : undefined
                      }
                      type="button"
                      aria-pressed={selection.includes(card.id)}
                      onClick={() => {
                        select(card.id);
                      }}
                    >
                      {card.texts["title"]?.trim() ? card.texts["title"] : "Untitled card"}
                    </button>
                  </td>
                  <td>{column.texts["title"]}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      ) : (
        <div
          style={{
            display: "flex",
            gap: size.space["2"],
            overflowX: "auto",
            alignItems: "stretch",
          }}
        >
          {columns.map((column) => {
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
                    const task = stringProp(card, "taskId").trim();
                    const title = (card.texts["title"] ?? "").trim();
                    const fallbackTitle = !task && !title ? "Untitled card" : title;
                    return (
                      <div
                        key={card.id}
                        role="listitem"
                        data-kanban-card={card.id}
                        style={{
                          position: "relative",
                          borderRadius: size.radius.sm,
                          padding: size.space["2"],
                          border: `${String(size.space["1"] / 4)}px solid ${selected ? color["focus.ring"] : color["border.default"]}`,
                          background: color["surface.panel"],
                          display: "grid",
                          gap: size.space["1"],
                        }}
                      >
                        {drop?.at === "before" && "id" in drop && drop.id === card.id && (
                          <InsertionLine />
                        )}
                        <button
                          ref={(button) =>
                            button ? activeRegistry.register(card.id, button) : undefined
                          }
                          type="button"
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
                            padding: 0,
                            border: 0,
                            color: color["text.primary"],
                            background: "transparent",
                            font: "inherit",
                            userSelect: "none",
                            cursor: "grab",
                            display: "grid",
                            gap: size.space["1"],
                            overflowWrap: "anywhere",
                          }}
                        >
                          {task && (
                            <span
                              style={{
                                color: color["text.secondary"],
                                fontSize: typography.caption.size,
                              }}
                            >
                              {task}{" "}
                            </span>
                          )}
                          <strong>{fallbackTitle}</strong>
                        </button>
                        <KanbanCardMeta node={card} />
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
      )}
      {problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {problem}
        </div>
      )}
    </div>
  );
}
