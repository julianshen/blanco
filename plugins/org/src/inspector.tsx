import { useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Scene, SceneNode } from "@blanco/model";
import {
  Input,
  Select,
  resolveBoundTarget,
  useBoundConfirmation,
  useBoundText,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  POSITION,
  REPARENT,
  canEdit,
  departmentIdOf,
  departmentName,
  departmentsOf,
  directReports,
  fieldInput,
  managerIdOf,
  managerName,
  peopleOf,
  personIdOf,
  positionTitle,
  positionsOf,
  reparentInput,
  wouldCreateCycle,
} from "./org-data";
import { DeletePosition } from "./delete-position";
import { controlsCss } from "./styles";
import { useScene, useStatus } from "./scene-hooks";

function PositionTitleInput({
  editor,
  positionId,
  writable,
}: {
  readonly editor: Editor;
  readonly positionId: Id;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(
    editor,
    { nodeId: positionId, field: "title" },
    { writable, idleMs: 0 },
  );
  return (
    <label style={labelCss}>
      <span>Position</span>
      <Input
        type="text"
        key={text.key}
        ref={text.ref}
        defaultValue={text.value}
        disabled={!writable}
      />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}

function ChangeManager({
  editor,
  scene,
  position,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly position: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [chosen, choose] = useState<Id | null>(null);
  const review = useBoundConfirmation(editor, position.id);
  const currentManagerId = managerIdOf(position);
  const currentDeptId = departmentIdOf(position);
  const confirmation =
    review.pending && chosen
      ? resolveBoundTarget(scene, chosen, (node) => node.type === POSITION)
      : undefined;
  const candidates = positionsOf(scene).filter((candidate) => {
    if (candidate.id === position.id) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      positionTitle(candidate).toLowerCase().includes(q) ||
      departmentName(scene, departmentIdOf(candidate)).toLowerCase().includes(q)
    );
  });

  const executeReparent = (targetManagerId: Id | null): void => {
    const result = editor.execute(REPARENT, reparentInput(position.id, targetManagerId), "toolbar");
    if (!result.ok) {
      report(result.problem.message);
      return;
    }
    report("");
    review.cancel();
    setOpen(false);
    setQuery("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) {
        setOpen(true);
        report(settled.problem.message);
      }
    });
  };

  const chooseManager = (targetManagerId: Id | null): void => {
    if (targetManagerId === currentManagerId) {
      setOpen(false);
      return;
    }
    if (wouldCreateCycle(scene, position.id, targetManagerId)) {
      report("Reparent would create a cycle. Choose a manager outside this position's subtree.");
      return;
    }
    const targetNode =
      targetManagerId === null ? undefined : scene.nodes.find((n) => n.id === targetManagerId);
    const nextDeptId = targetNode ? departmentIdOf(targetNode) : null;
    if (targetNode && currentDeptId && nextDeptId && nextDeptId !== currentDeptId) {
      if (review.open((live) => resolveBoundTarget(live, targetNode.id))) choose(targetNode.id);
      report("");
      return;
    }
    executeReparent(targetManagerId);
  };

  const confirm = (targetId: Id): void => {
    review.confirm((sourceId, live) => {
      if (!canEdit(editor, sourceId) || wouldCreateCycle(live, sourceId, targetId)) {
        report("The reporting structure changed. Choose the new manager again.");
        return;
      }
      executeReparent(targetId);
    });
  };

  return (
    <div style={{ display: "grid", gap: size.space["2"] }}>
      <button
        type="button"
        disabled={!writable}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          review.cancel();
          report("");
        }}
      >
        Change manager
      </button>
      {review.problem && <p role="alert">{review.problem}</p>}
      {open && (
        <div
          role="group"
          aria-label="Change manager"
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["2"],
            border: `1px solid ${color["border.default"]}`,
            borderRadius: size.radius.sm,
          }}
        >
          <label style={labelCss}>
            <span>Search manager</span>
            <Input
              type="search"
              aria-label="Search manager"
              placeholder="Filter positions or departments"
              value={query}
              onChange={(event) => {
                setQuery(event.currentTarget.value);
              }}
            />
          </label>
          <div style={{ display: "grid", gap: size.space["1"] }}>
            <button
              type="button"
              disabled={!writable || currentManagerId === null}
              onClick={() => {
                chooseManager(null);
              }}
            >
              Top level (no manager)
            </button>
            {candidates.map((candidate) => {
              const cycle = wouldCreateCycle(scene, position.id, candidate.id);
              const isCurrent = candidate.id === currentManagerId;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  disabled={!writable || isCurrent}
                  onClick={() => {
                    chooseManager(candidate.id);
                  }}
                >
                  {positionTitle(candidate)} ({departmentName(scene, departmentIdOf(candidate))})
                  {cycle ? " — cycle blocked" : ""}
                  {isCurrent ? " — current" : ""}
                </button>
              );
            })}
          </div>
          {confirmation && (
            <div
              role="group"
              aria-label="Confirm cross-department move"
              data-blanco-pending-text={true}
              style={{
                display: "grid",
                gap: size.space["2"],
                padding: size.space["2"],
                background: color["surface.warningSubtle"],
                borderRadius: size.radius.sm,
              }}
            >
              <strong>Cross-department move confirmation</strong>
              <span>Current manager: {managerName(scene, currentManagerId)}</span>
              <span>
                New manager: {managerName(scene, confirmation.id)} (
                {departmentName(scene, departmentIdOf(confirmation))})
              </span>
              <div style={{ display: "flex", gap: size.space["2"] }}>
                <button
                  type="button"
                  disabled={!writable}
                  onClick={() => {
                    confirm(confirmation.id);
                  }}
                >
                  Confirm move
                </button>
                <button
                  type="button"
                  onClick={() => {
                    review.cancel();
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Position inspector shared by the desktop sidebar and phone bottom sheet. */
export function OrgPositionInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const position =
    selection.length === 1
      ? scene.nodes.find((node) => node.id === selection[0] && node.type === POSITION)
      : undefined;
  return position ? (
    <PositionDetails key={position.id} editor={editor} scene={scene} position={position} />
  ) : null;
}

function PositionDetails({
  editor,
  scene,
  position,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly position: SceneNode;
}): ReactNode {
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");
  const writable = canEdit(editor, position.id) && status !== "read-only";
  const departments = departmentsOf(scene);
  const people = peopleOf(scene);
  const reports = directReports(scene, position.id);
  const currentManager = managerName(scene, managerIdOf(position));

  const setField = (path: readonly string[], value: string | null): void => {
    const result = editor.execute(
      "core.field.set",
      fieldInput(position.id, path, value),
      "toolbar",
    );
    if (!result.ok) {
      setProblem(result.problem.message);
      return;
    }
    setProblem("");
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setProblem(settled.problem.message);
    });
  };

  return (
    <div
      data-org-ui=""
      style={{
        display: "grid",
        gap: size.space["3"],
        fontSize: typography.body.size,
      }}
    >
      <style>{controlsCss}</style>
      <PositionTitleInput editor={editor} positionId={position.id} writable={writable} />
      <label style={labelCss}>
        <span>Department</span>
        <Select
          value={departmentIdOf(position) ?? ""}
          disabled={!writable}
          onChange={(event) => {
            const v = event.currentTarget.value;
            setField(["departmentId"], v || null);
          }}
        >
          <option value="">Unassigned</option>
          {departments.map((dept) => (
            <option key={dept.id} value={dept.id}>
              {dept.texts["name"] ?? dept.id}
            </option>
          ))}
        </Select>
      </label>
      <label style={labelCss}>
        <span>Holder</span>
        <Select
          value={personIdOf(position) ?? ""}
          disabled={!writable}
          onChange={(event) => {
            const v = event.currentTarget.value;
            setField(["personId"], v || null);
          }}
        >
          <option value="">Vacant</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.texts["name"] ?? person.id}
            </option>
          ))}
        </Select>
      </label>
      <div style={labelCss}>
        <span>Reports to</span>
        <span style={{ color: color["text.secondary"] }}>{currentManager}</span>
      </div>
      <div style={labelCss}>
        <span>Direct teams</span>
        <span style={{ color: color["text.secondary"] }}>
          {reports.length > 0 ? reports.map(positionTitle).join(" · ") : "None"}
        </span>
      </div>
      <ChangeManager
        editor={editor}
        scene={scene}
        position={position}
        writable={writable}
        report={setProblem}
      />
      <DeletePosition
        editor={editor}
        scene={scene}
        position={position}
        reports={reports}
        writable={writable}
        report={setProblem}
      />
      {problem && (
        <div
          role="alert"
          style={{
            display: "grid",
            gap: size.space["1"],
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            background: color["surface.dangerSubtle"],
            color: color["text.danger"],
          }}
        >
          <span>{problem}</span>
        </div>
      )}
    </div>
  );
}

const labelCss: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
};
