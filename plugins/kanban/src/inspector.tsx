import { useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { type Id, type Scene, type SceneNode } from "@blanco/model";
import type { PanelProps } from "@blanco/react";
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
  tagsOf,
  unchangedPlacement,
} from "./kanban-data";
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
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly card: SceneNode;
  readonly report: (message: string) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [columnId, choose] = useState<Id>("");
  const boardId = scene.nodes.find((node) => node.id === card.parentId)?.parentId;
  const columns = boardId ? children(scene, boardId, COLUMN) : [];
  const selected = columns.some((column) => column.id === columnId) ? columnId : "";
  const relocate = (at: "first" | "last"): void => {
    if (!selected) return;
    const destination = { columnId: selected, position: { at } };
    if (unchangedPlacement(editor.session.snapshot().scene, card, destination)) {
      setOpen(false);
      return;
    }
    const result = editor.execute(MOVE, moveInput(card.id, destination), "toolbar");
    if (!result.ok) report(result.problem.message);
    else {
      report("");
      setOpen(false);
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) {
          setOpen(true);
          report(settled.problem.message);
        }
      });
    }
  };
  const reason = (at: "first" | "last"): string | undefined => {
    if (!selected) return "Choose a column first";
    const result = editor.availability(
      MOVE,
      moveInput(card.id, { columnId: selected, position: { at } }),
    );
    return result.available ? undefined : result.reason;
  };
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        Move to
      </button>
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
          {(["first", "last"] as const).map((at) => {
            const blocked = reason(at);
            return (
              <button
                key={at}
                type="button"
                disabled={blocked !== undefined}
                title={blocked}
                onClick={() => {
                  relocate(at);
                }}
              >
                {at === "first" ? "First" : "Last"}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PropertyField({
  label,
  value,
  writable,
  commit,
}: {
  readonly label: string;
  readonly value: string;
  readonly writable: boolean;
  readonly commit: (value: string) => void;
}): ReactNode {
  const [draft, edit] = useState<string | null>(null);
  return (
    <label>
      {label}
      <input
        value={draft ?? value}
        readOnly={!writable}
        onChange={(event) => {
          edit(event.currentTarget.value);
        }}
        onBlur={() => {
          if (writable && draft !== null && draft !== value) commit(draft);
          edit(null);
        }}
      />
    </label>
  );
}

function CardFields({
  editor,
  scene,
  card,
  surface,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly card: SceneNode;
  readonly surface: PanelProps["surface"];
}): ReactNode {
  const [problem, report] = useState("");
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
      <h3 style={{ margin: 0, fontSize: typography.heading.size }}>Card properties</h3>
      {column && <div>Column · {column.texts["title"]}</div>}
      <CardText
        editor={editor}
        cardId={card.id}
        field="title"
        label="Title"
        value={card.texts["title"] ?? ""}
        writable={writable}
        report={report}
      />
      <CardText
        editor={editor}
        cardId={card.id}
        field="acceptance"
        label="Acceptance text"
        value={card.texts["acceptance"] ?? ""}
        writable={writable}
        report={report}
      />
      <PropertyField
        label="Assignee"
        value={stringProp(card, "assignee")}
        writable={writable}
        commit={(value) => {
          write(["assignee"], value.trim() || null);
        }}
      />
      <PropertyField
        label="Deadline"
        value={stringProp(card, "deadline")}
        writable={writable}
        commit={(value) => {
          write(["deadline"], value.trim() || null);
        }}
      />
      <PropertyField
        label="Tags"
        value={tagsOf(card).join(", ")}
        writable={writable}
        commit={(value) => {
          write(
            ["tags"],
            value
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
          );
        }}
      />
      <fieldset>
        <legend>Checklist</legend>
        {checklist(card).map((item) => (
          <label key={item.id} className="blanco-kanban-checklist">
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
      </fieldset>
      {writable && <MoveTo editor={editor} scene={scene} card={card} report={report} />}
      {problem && (
        <div role="alert" style={{ color: color["text.danger"] }}>
          {problem}
        </div>
      )}
    </div>
  );
}

export function KanbanCardInspector({ editor, selection, surface }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const card =
    selection.length === 1
      ? scene.nodes.find((node) => node.id === selection[0] && node.type === CARD)
      : undefined;
  return card ? (
    <CardFields key={card.id} editor={editor} scene={scene} card={card} surface={surface} />
  ) : null;
}
