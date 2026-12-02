import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Editor } from "@blanco/editor";
import { type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";
import {
  useBoundField,
  useBoundConfirmation,
  useFocusTargets,
  resolveBoundTarget,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import { CardText } from "./card-text";
import {
  CARD,
  COLUMN,
  MOVE,
  canEdit,
  children,
  fieldInput,
  moveInput,
  stringProp,
  type Position,
  unchangedPlacement,
} from "./kanban-data";
import { useKanbanFocus } from "./focus-targets";
import { controlsCss } from "./styles";
import { useScene, useStatus } from "./scene-hooks";

interface ChecklistItem {
  readonly id: string;
  readonly text: string;
  readonly done: boolean;
  readonly order: string;
}

function checklist(node: SceneNode): readonly ChecklistItem[] {
  const items = node.props["checklist"];
  if (!items || typeof items !== "object" || Array.isArray(items)) return [];
  return Object.entries(items)
    .flatMap(([id, value]) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return [];
      const { text, done, order } = value as Readonly<Record<string, unknown>>;
      return typeof text === "string" && typeof done === "boolean" && typeof order === "string"
        ? [{ id, text, done, order }]
        : [];
    })
    .sort((a, b) =>
      a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

function MoveTo({
  editor,
  scene,
  card,
  surface,
  focusCard,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly card: SceneNode;
  readonly surface: PanelProps["surface"];
  readonly focusCard: (cardId: Id) => boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const confirmation = useBoundConfirmation(editor, card.id);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<{
    readonly cardId: Id;
    readonly targetColumnId: Id;
    readonly expectedActive: Element | null;
  } | null>(null);
  const open = confirmation.pending;
  const [columnId, choose] = useState<Id>("");
  const boardId = scene.nodes.find((node) => node.id === card.parentId)?.parentId;
  const columns = boardId ? children(scene, boardId, COLUMN) : [];
  const selected = columns.some((column) => column.id === columnId) ? columnId : "";
  useLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    if (surface === "sheet") {
      pendingFocusRef.current = null;
      return;
    }
    if (card.id !== pending.cardId || card.parentId !== pending.targetColumnId) return;
    const restoreIfUnchanged = (): boolean => {
      const active = document.activeElement;
      if (active !== pending.expectedActive && active !== document.body && active !== null) {
        return true;
      }
      return focusCard(pending.cardId);
    };
    if (restoreIfUnchanged()) {
      pendingFocusRef.current = null;
      return;
    }
    const frame = requestAnimationFrame(() => {
      pendingFocusRef.current = null;
      if (!restoreIfUnchanged()) triggerRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [card.id, card.parentId, focusCard, surface]);
  const relocate = (position: Position): void => {
    if (!selected) return;
    const current = editor.session.snapshot().scene;
    if (
      !resolveBoundTarget(
        current,
        selected,
        (node) => node.type === COLUMN && node.parentId === boardId,
      )
    ) {
      report("The chosen column is unavailable. Choose it again.");
      return;
    }
    if (
      "id" in position &&
      !resolveBoundTarget(
        current,
        position.id,
        (node) => node.type === CARD && node.parentId === selected,
      )
    ) {
      report("The chosen card is unavailable. Choose it again.");
      return;
    }
    confirmation.confirm(() => {
      move(position);
    });
  };
  const move = (position: Position): void => {
    const destination = { columnId: selected, position };
    if (unchangedPlacement(editor.session.snapshot().scene, card, destination)) {
      confirmation.cancel();
      triggerRef.current?.focus();
      return;
    }
    const result = editor.execute(MOVE, moveInput(card.id, destination), "toolbar");
    if (!result.ok) report(result.problem.message);
    else {
      report("");
      triggerRef.current?.focus();
      confirmation.cancel();
      if (surface !== "sheet") {
        pendingFocusRef.current = {
          cardId: card.id,
          targetColumnId: selected,
          expectedActive: document.activeElement,
        };
      }
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) {
          confirmation.open();
          report(settled.problem.message);
        }
      });
    }
  };
  const reason = (position: Position): string | undefined => {
    if (!selected) return "Choose a column first";
    const result = editor.availability(MOVE, moveInput(card.id, { columnId: selected, position }));
    return result.available ? undefined : result.reason;
  };
  const destinations: {
    readonly key: string;
    readonly position: Position;
    readonly label: string;
  }[] = children(scene, selected, CARD)
    .filter(({ id }) => id !== card.id)
    .map((target) => {
      const title = (target.texts["title"] ?? "").trim();
      return {
        key: `before:${target.id}`,
        position: { at: "before", id: target.id },
        label: `Before ${[stringProp(target, "taskId"), title === "" ? target.id : title].filter(Boolean).join(" ")}`,
      };
    });
  destinations.push({ key: "last", position: { at: "last" }, label: "Last" });
  return (
    <div>
      <button
        ref={triggerRef}
        type="button"
        className="blanco-kanban-secondary"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            confirmation.cancel();
            triggerRef.current?.focus();
          } else confirmation.open();
        }}
      >
        Move to
      </button>
      {confirmation.problem && <p role="alert">{confirmation.problem}</p>}
      {open && (
        <div role="group" aria-label="Move to">
          <label>
            Column
            <select
              value={selected}
              onChange={(event) => {
                choose(event.currentTarget.value);
              }}
            >
              <option value="">Choose a column</option>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.texts["title"]}
                </option>
              ))}
            </select>
          </label>
          {destinations.map(({ key, position, label }) => {
            const blocked = reason(position);
            return (
              <button
                key={key}
                type="button"
                disabled={blocked !== undefined}
                title={blocked}
                onClick={() => {
                  relocate(position);
                }}
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              confirmation.cancel();
              triggerRef.current?.focus();
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

function PropertyField({
  editor,
  id,
  path,
  label,
  writable,
  parse,
  format,
}: {
  readonly editor: Editor;
  readonly id: Id;
  readonly path: string;
  readonly label: string;
  readonly writable: boolean;
  readonly parse: (value: string) => string | string[] | null;
  readonly format?: (value: JsonValue | undefined) => string;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "node", id, path: [path] },
    { writable, parse, ...(format ? { format } : {}) },
  );
  return (
    <label>
      {label}
      <input key={field.key} {...field.input} />
      {field.problem && <span role="alert">{field.problem}</span>}
    </label>
  );
}

function CardFields({
  editor,
  scene,
  card,
  surface,
  focusCard,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly card: SceneNode;
  readonly surface: PanelProps["surface"];
  readonly focusCard: (cardId: Id) => boolean;
}): ReactNode {
  const [problem, report] = useState("");
  const checklistLabel = useId();
  useStatus(editor);
  const writable = canEdit(editor, card.id);
  const column = scene.nodes.find((node) => node.id === card.parentId && node.type === COLUMN);
  const write = (path: string[], value: string | string[] | boolean | null): void => {
    const result = editor.execute("core.field.set", fieldInput(card.id, path, value), "toolbar");
    if (!result.ok) report(result.problem.message);
    else {
      report("");
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) report(settled.problem.message);
      });
    }
  };
  return (
    <div
      className="blanco-kanban-fields"
      style={
        {
          "--kanban-target": `${String(surface === "sheet" ? size["target.min"] : size["target.desktop"])}px`,
        } as CSSProperties
      }
    >
      <style>{controlsCss}</style>
      {column && <div>Column · {column.texts["title"]}</div>}
      {writable && (
        <MoveTo
          editor={editor}
          scene={scene}
          card={card}
          surface={surface}
          focusCard={focusCard}
          report={report}
        />
      )}
      <CardText editor={editor} cardId={card.id} field="title" label="Title" writable={writable} />
      <CardText
        editor={editor}
        cardId={card.id}
        field="acceptance"
        label="Acceptance text"
        writable={writable}
      />
      <PropertyField
        editor={editor}
        id={card.id}
        path="assignee"
        label="Assignee"
        writable={writable}
        parse={(value) => value.trim() || null}
      />
      <PropertyField
        editor={editor}
        id={card.id}
        path="deadline"
        label="Deadline"
        writable={writable}
        parse={(value) => value.trim() || null}
      />
      <PropertyField
        editor={editor}
        id={card.id}
        path="tags"
        label="Tags"
        writable={writable}
        format={(value) =>
          Array.isArray(value) ? value.filter((tag) => typeof tag === "string").join(", ") : ""
        }
        parse={(value) =>
          value
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
        }
      />
      <div
        role="group"
        className="blanco-kanban-group"
        aria-labelledby={checklistLabel}
        aria-label="Checklist"
      >
        <span id={checklistLabel} className="blanco-kanban-group-label">
          Checklist
        </span>
        {checklist(card).map((item) => (
          <label
            key={item.id}
            className="blanco-kanban-checklist"
            style={{
              textTransform: "none",
              letterSpacing: "normal",
              fontWeight: 400,
              fontSize: typography.body.size,
            }}
          >
            <input
              type="checkbox"
              checked={item.done}
              disabled={!writable}
              onChange={(event) => {
                write(["checklist", item.id, "done"], event.currentTarget.checked);
              }}
            />
            {item.text}
          </label>
        ))}
      </div>
      {problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {problem}
        </div>
      )}
    </div>
  );
}

export function KanbanCardInspector({
  editor,
  selection,
  surface,
  focusCard,
}: PanelProps & { readonly focusCard?: (cardId: Id) => boolean }): ReactNode {
  const scene = useScene(editor);
  const kanbanFocus = useKanbanFocus();
  const focusTargets = useFocusTargets();
  const focusInBoard = useCallback(
    (id: Id) => focusTargets?.focus(editor, id) ?? false,
    [editor, focusTargets],
  );
  const resolvedFocusCard = focusCard ?? kanbanFocus?.focus ?? focusInBoard;
  const card =
    selection.length === 1
      ? scene.nodes.find((node) => node.id === selection[0] && node.type === CARD)
      : undefined;
  return card ? (
    <CardFields
      key={card.id}
      editor={editor}
      scene={scene}
      card={card}
      surface={surface}
      focusCard={resolvedFocusCard}
    />
  ) : null;
}
