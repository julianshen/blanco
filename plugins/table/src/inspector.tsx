import { Input } from "@blanco/react";
import {
  useCallback,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { PanelProps } from "@blanco/react";
import type { JsonValue } from "@blanco/model";
import { color, size } from "@blanco/theme";
import { TABLE_COMMANDS, TABLE_ENTITY, tableFields, type TableField } from "./rules";

const stack: CSSProperties = { display: "grid", gap: size.space["2"], minWidth: 0 };
const actions: CSSProperties = { display: "flex", flexWrap: "wrap", gap: size.space["2"] };
const target: CSSProperties = {
  minHeight: size["target.min"],
  minWidth: size["target.min"],
  boxSizing: "border-box",
};

function formText(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function FieldRow({
  field,
  first,
  last,
  writable,
  run,
}: {
  readonly field: TableField;
  readonly first: boolean;
  readonly last: boolean;
  readonly writable: boolean;
  readonly run: (command: string, input: Record<string, JsonValue>) => boolean;
}): ReactNode {
  const { partId } = field;
  const [proposed, setProposed] = useState<string>();
  return (
    <fieldset style={stack}>
      <legend>{field.name}</legend>
      <span>
        {field.type}
        {field.key ? " · Primary key" : ""}
      </span>
      <form
        style={stack}
        onSubmit={(event) => {
          event.preventDefault();
          if (
            run(TABLE_COMMANDS.rename, {
              partId,
              name: formText(new FormData(event.currentTarget), "name"),
            })
          )
            setProposed(undefined);
        }}
      >
        <label style={stack}>
          Field name
          <Input
            key={partId}
            data-blanco-pending-text={proposed !== undefined && proposed !== field.name}
            onChange={(event) => {
              setProposed(event.currentTarget.value);
            }}
            name="name"
            defaultValue={field.name}
            style={target}
            readOnly={!writable}
            required
          />
        </label>
        <div style={actions}>
          <button type="submit" style={target} disabled={!writable}>
            Rename field
          </button>
          <button
            type="button"
            style={target}
            disabled={!writable || first}
            onClick={() => {
              run(TABLE_COMMANDS.move, { partId, direction: "up" });
            }}
          >
            Move up
          </button>
          <button
            type="button"
            style={target}
            disabled={!writable || last}
            onClick={() => {
              run(TABLE_COMMANDS.move, { partId, direction: "down" });
            }}
          >
            Move down
          </button>
          <button
            type="button"
            style={target}
            disabled={!writable}
            onClick={() => {
              run(TABLE_COMMANDS.remove, { partId });
            }}
          >
            Remove field
          </button>
        </div>
      </form>
    </fieldset>
  );
}

function AddField({
  writable,
  run,
}: {
  readonly writable: boolean;
  readonly run: (command: string, input: Record<string, JsonValue>) => boolean;
}): ReactNode {
  const [primaryKey, setPrimaryKey] = useState(false);
  return (
    <form
      aria-label="Add field"
      style={stack}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        if (
          run(TABLE_COMMANDS.add, {
            name: formText(data, "name"),
            type: formText(data, "type"),
            key: data.has("key"),
          })
        ) {
          form.reset();
          setPrimaryKey(false);
        }
      }}
    >
      <label style={stack}>
        Field name
        <Input name="name" style={target} readOnly={!writable} required />
      </label>
      <label style={stack}>
        Field type
        <Input name="type" defaultValue="text" style={target} readOnly={!writable} required />
      </label>
      <label style={{ ...actions, alignItems: "center" }}>
        <Input
          name="key"
          type="checkbox"
          checked={primaryKey}
          onChange={(e) => {
            setPrimaryKey(e.currentTarget.checked);
          }}
          data-blanco-pending-text={primaryKey}
          style={target}
          disabled={!writable}
        />{" "}
        Primary key
      </label>
      <button type="submit" style={target} disabled={!writable}>
        Add field
      </button>
    </form>
  );
}

export function TableInspector({ editor, selection, surface }: PanelProps): ReactNode {
  const { session } = editor;
  const scene = useSyncExternalStore(
    useCallback((listener) => session.subscribe(listener), [session]),
    useCallback(() => session.snapshot().scene, [session]),
  );
  const status = useSyncExternalStore(
    useCallback((listener) => session.subscribeStatus(listener), [session]),
    useCallback(() => session.status().kind, [session]),
  );
  const [error, setError] = useState<{ readonly id: string; readonly message: string } | null>(
    null,
  );
  const node =
    selection.length === 1
      ? scene.nodes.find(({ id, type }) => id === selection[0] && type === TABLE_ENTITY)
      : undefined;
  if (!node) return null;
  const nodeId = node.id;
  const writable =
    status !== "read-only" &&
    status !== "closed" &&
    status !== "opening" &&
    editor.availability("core.node.setPose", { id: nodeId, pose: { ...node.pose } }).available;
  const fields = tableFields(node);
  const run = (command: string, input: Record<string, JsonValue>): boolean => {
    const result = editor.execute(
      command,
      { ...input, nodeId },
      surface === "sheet" ? "touch" : "toolbar",
    );
    setError(result.ok ? null : { id: nodeId, message: result.problem.message });
    if (result.ok) {
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) setError({ id: nodeId, message: settled.problem.message });
      });
    }
    return result.ok;
  };

  return (
    <div key={nodeId} style={{ ...stack, color: color["text.primary"], padding: size.space["3"] }}>
      <strong>{node.texts["title"] ?? "Table"}</strong>
      {error?.id === nodeId && <p role="alert">{error.message}</p>}
      <AddField writable={writable} run={run} />
      {fields.map((field, index) => (
        <FieldRow
          key={field.partId}
          field={field}
          first={index === 0}
          last={index === fields.length - 1}
          writable={writable}
          run={run}
        />
      ))}
    </div>
  );
}
