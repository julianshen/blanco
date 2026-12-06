import { useState, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Scene, SceneNode } from "@blanco/model";
import { Input, Select, useBoundText, type PanelProps } from "@blanco/react";
import { size } from "@blanco/theme";
import {
  DEPARTMENT,
  PERSON,
  POSITION,
  canEdit,
  fieldInput,
  personIdOf,
  positionTitle,
  positionsOf,
} from "./org-data";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

const fields = { display: "grid", gap: size.space["3"] };
const labelStyle = { display: "grid", gap: size.space["1"] };

function RecordFields({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div data-org-ui="" style={fields}>
      <style>{controlsCss}</style>
      {children}
    </div>
  );
}

function RecordText({
  editor,
  id,
  field,
  label,
  writable,
}: {
  readonly editor: Editor;
  readonly id: Id;
  readonly field: "name" | "title";
  readonly label: string;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(editor, { nodeId: id, field }, { writable });
  return (
    <label style={labelStyle}>
      <span>{label}</span>
      <Input key={text.key} ref={text.ref} defaultValue={text.value} readOnly={!writable} />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}

function selectedRecord(
  scene: Scene,
  selection: readonly Id[],
  type: string,
): SceneNode | undefined {
  if (selection.length !== 1) return undefined;
  return scene.nodes.find((node) => node.id === selection[0] && node.type === type);
}

/** Department name panel for both Org presentations. */
export function OrgDepartmentInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const department = selectedRecord(scene, selection, DEPARTMENT);
  if (!department) return null;
  return (
    <RecordFields>
      <RecordText
        editor={editor}
        id={department.id}
        field="name"
        label="Name"
        writable={status !== "read-only" && canEdit(editor, department.id)}
      />
    </RecordFields>
  );
}

/**
 * Person details and the positions that reference this person's stable ID.
 * [draft] Person title is stored as optional named text at `title`.
 */
export function OrgPersonInspector({ editor, selection, surface }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const person = selectedRecord(scene, selection, PERSON);
  return person ? (
    <PersonDetails key={person.id} editor={editor} scene={scene} id={person.id} surface={surface} />
  ) : null;
}

function PersonDetails({
  editor,
  scene,
  id,
  surface,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly id: Id;
  readonly surface: PanelProps["surface"];
}): ReactNode {
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");
  const writable = status !== "read-only" && canEdit(editor, id);
  const positions = positionsOf(scene);
  const assigned = positions.filter((position) => personIdOf(position) === id);
  const vacant = positions.filter((position) => personIdOf(position) === null);

  function changeHolder(positionId: Id, assign: boolean): void {
    const live = editor.session.snapshot().scene;
    const position = live.nodes.find((node) => node.id === positionId && node.type === POSITION);
    if (!position) {
      setProblem("The position is unavailable");
      return;
    }
    if (personIdOf(position) !== (assign ? null : id)) {
      setProblem("The position holder changed. Choose a position again.");
      return;
    }
    const result = editor.execute(
      "core.field.set",
      fieldInput(positionId, ["personId"], assign ? id : null),
      surface === "sheet" ? "touch" : "toolbar",
    );
    if (!result.ok) {
      setProblem(result.problem.message);
      return;
    }
    setProblem("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setProblem(settled.problem.message);
    });
  }

  return (
    <RecordFields>
      <RecordText editor={editor} id={id} field="name" label="Name" writable={writable} />
      <RecordText editor={editor} id={id} field="title" label="Title" writable={writable} />
      <div role="group" aria-label="Assigned positions" style={labelStyle}>
        <strong>Assigned positions</strong>
        {assigned.length === 0 ? (
          <span>Unassigned</span>
        ) : (
          <ul style={{ ...labelStyle, marginBlock: 0, paddingInlineStart: size.space["4"] }}>
            {assigned.map((position) => {
              const title = positionTitle(position);
              return (
                <li key={position.id}>
                  <span>{title} </span>
                  <button
                    type="button"
                    aria-label={`Unassign ${title}`}
                    disabled={!writable}
                    onClick={() => {
                      changeHolder(position.id, false);
                    }}
                  >
                    Unassign
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <label style={labelStyle}>
        <span>Assign position</span>
        <Select
          value=""
          disabled={!writable || vacant.length === 0}
          onChange={(event) => {
            const positionId = event.currentTarget.value;
            if (positionId) changeHolder(positionId, true);
          }}
        >
          <option value="">Choose a position</option>
          {vacant.map((position) => (
            <option key={position.id} value={position.id}>
              {positionTitle(position)}
            </option>
          ))}
        </Select>
      </label>
      {problem && <div role="alert">{problem}</div>}
    </RecordFields>
  );
}
