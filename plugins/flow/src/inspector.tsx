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
  DECISION,
  EDGE,
  INSERT_STEP,
  SET_LANE,
  canEdit,
  decisionWarnings,
  edgeCondition,
  insertStepInput,
  isStep,
  laneIdOf,
  laneTitle,
  lanesOf,
  outgoingEdges,
  responsibleRoleOf,
  setLaneInput,
  stepLabel,
  stepsOf,
  targetLabel,
} from "./flow-data";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

function StepTextInput({
  editor,
  nodeId,
  writable,
}: {
  readonly editor: Editor;
  readonly nodeId: Id;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(
    editor,
    { nodeId: nodeId, field: "label" },
    { writable, idleMs: 0 },
  );
  return (
    <label style={labelCss}>
      <span>Step</span>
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

function ConnectBranchPanel({
  editor,
  scene,
  sourceStep,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly sourceStep: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const review = useBoundConfirmation(editor, sourceStep.id);
  const [targetId, setTargetId] = useState<Id>("");
  const [condition, setCondition] = useState("");
  const open = review.pending;
  const destinations = stepsOf(scene).filter((s) => s.id !== sourceStep.id);
  const selectedDest = resolveBoundTarget(scene, targetId, isStep)?.id ?? "";
  const submitBranch = (): void => {
    const target = resolveBoundTarget(editor.session.snapshot().scene, targetId, isStep);
    if (!target) {
      report("The chosen destination is no longer available.");
      return;
    }
    review.confirm((source) => {
      const result = editor.execute(
        "core.edge.connect",
        {
          type: EDGE,
          a: { kind: "bound", target: source, portId: "out", fallback: { x: 0, y: 0 } },
          b: { kind: "bound", target: target.id, portId: "in", fallback: { x: 0, y: 0 } },
          texts: condition.trim() ? { condition: condition.trim() } : {},
        },
        "toolbar",
      );
      report(result.ok ? "" : result.problem.message);
      if (result.ok) setCondition("");
      else review.open();
    });
  };

  return (
    <div style={{ display: "grid", gap: size.space["2"] }}>
      <button
        type="button"
        disabled={!writable || destinations.length === 0}
        aria-expanded={open}
        onClick={() => {
          if (open) review.cancel();
          else if (review.open()) {
            setTargetId(destinations[0]?.id ?? "");
            setCondition("");
          }
          report("");
        }}
      >
        Connect branch
      </button>
      {review.problem && <p role="alert">{review.problem}</p>}
      {open && (
        <div
          role="group"
          aria-label="Connect branch"
          data-blanco-pending-text={condition !== "" || targetId !== (destinations[0]?.id ?? "")}
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["2"],
            border: `1px solid ${color["border.default"]}`,
            borderRadius: size.radius.sm,
          }}
        >
          <label style={labelCss}>
            <span>Condition</span>
            <Input
              type="text"
              aria-label="Branch condition"
              placeholder="e.g. Yes, No · revise"
              value={condition}
              onChange={(e) => {
                setCondition(e.currentTarget.value);
              }}
            />
          </label>
          <label style={labelCss}>
            <span>Destination</span>
            <Select
              aria-label="Branch destination"
              value={selectedDest}
              onChange={(e) => {
                setTargetId(e.currentTarget.value);
              }}
            >
              <option value="">Choose a destination</option>
              {destinations.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {stepLabel(dest)}
                </option>
              ))}
            </Select>
          </label>
          {targetId && !selectedDest && (
            <p role="alert">The chosen destination is no longer available.</p>
          )}
          <button type="button" disabled={!selectedDest || !writable} onClick={submitBranch}>
            Add branch
          </button>
        </div>
      )}
    </div>
  );
}

/** Shared sidebar and phone sheet inspector for U-05 flow steps. */
export function FlowStepInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [problem, setProblem] = useState("");

  const step =
    selection.length === 1
      ? scene.nodes.find((n) => n.id === selection[0] && isStep(n))
      : undefined;
  if (!step) return null;

  const writable = canEdit(editor, step.id) && status !== "read-only";
  const lanes = lanesOf(scene);
  const currentLaneId = laneIdOf(step);
  const role = responsibleRoleOf(step);
  const outgoing = outgoingEdges(scene, step.id);
  const warnings = decisionWarnings(scene, step);

  const changeLane = (nextLaneId: Id | null): void => {
    const res = editor.execute(SET_LANE, setLaneInput(step.id, nextLaneId), "toolbar");
    if (!res.ok) setProblem(res.problem.message);
    else setProblem("");
  };

  const insertStepOn = (edgeId: Id): void => {
    const stepId = `step-${String(Date.now())}`;
    const newEdgeId = `edge-${String(Date.now())}`;
    const res = editor.execute(
      INSERT_STEP,
      insertStepInput(edgeId, stepId, newEdgeId, currentLaneId),
      "toolbar",
    );
    if (!res.ok) setProblem(res.problem.message);
    else setProblem("");
  };

  return (
    <div
      data-flow-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <StepTextInput
        key={`${step.id}:label`}
        editor={editor}
        nodeId={step.id}
        writable={writable}
      />
      <label style={labelCss}>
        <span>Lane</span>
        <Select
          value={currentLaneId ?? ""}
          disabled={!writable}
          onChange={(e) => {
            changeLane(e.currentTarget.value || null);
          }}
        >
          <option value="">Unassigned</option>
          {lanes.map((lane) => (
            <option key={lane.id} value={lane.id}>
              {laneTitle(lane)}
            </option>
          ))}
        </Select>
      </label>
      <div style={labelCss}>
        <span>Responsible role</span>
        <span style={{ color: color["text.secondary"] }}>{role || "Unassigned"}</span>
      </div>
      <div style={labelCss}>
        <span>
          {step.type === DECISION
            ? `Branches (${String(outgoing.length)} connected)`
            : `Outgoing (${String(outgoing.length)})`}
        </span>
        {outgoing.length === 0 ? (
          <span style={{ color: color["text.secondary"] }}>None</span>
        ) : (
          outgoing.map((edge) => (
            <div
              key={edge.id}
              style={{
                display: "grid",
                gap: size.space["1"],
                padding: size.space["2"],
                border: `1px solid ${color["border.default"]}`,
                borderRadius: size.radius.sm,
              }}
            >
              <span style={{ fontSize: typography.caption.size }}>
                {edgeCondition(edge) ? `${edgeCondition(edge)} → ` : "→ "}
                {targetLabel(scene, edge)}
              </span>
              <button
                type="button"
                disabled={!writable}
                onClick={() => {
                  insertStepOn(edge.id);
                }}
              >
                Insert step on {edgeCondition(edge) || targetLabel(scene, edge)}
              </button>
            </div>
          ))
        )}
      </div>
      {warnings.length > 0 && (
        <div
          role="status"
          aria-label="Flow warnings"
          style={{
            display: "grid",
            gap: size.space["1"],
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            background: color["surface.warningSubtle"],
            color: color["text.warning"],
          }}
        >
          {warnings.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
      )}
      <ConnectBranchPanel
        key={`connect-${step.id}`}
        editor={editor}
        scene={scene}
        sourceStep={step}
        writable={writable}
        report={setProblem}
      />
      {problem && (
        <div
          role="alert"
          style={{
            padding: size.space["2"],
            borderRadius: size.radius.sm,
            background: color["surface.dangerSubtle"],
            color: color["text.danger"],
          }}
        >
          {problem}
        </div>
      )}
    </div>
  );
}

const labelCss: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
};

/** Lane title and membership on both surfaces. The role has no atomic lane-wide edit command. */
export function FlowLaneInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const lane =
    selection.length === 1 ? lanesOf(scene).find(({ id }) => id === selection[0]) : undefined;
  if (!lane) return null;

  const steps = stepsOf(scene, lane.id);
  return (
    <div
      data-flow-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <LaneTitleInput
        key={lane.id}
        editor={editor}
        id={lane.id}
        writable={status !== "read-only" && canEdit(editor, lane.id)}
      />
      <div style={labelCss}>
        <strong>Responsible role</strong>
        <span>{responsibleRoleOf(lane) || "Unassigned"}</span>
      </div>
      <div style={labelCss}>
        <strong>Steps</strong>
        {steps.length > 0 ? (
          <ul style={{ marginBlock: 0, paddingInlineStart: size.space["4"] }}>
            {steps.map((step) => (
              <li key={step.id}>{stepLabel(step)}</li>
            ))}
          </ul>
        ) : (
          <span>None</span>
        )}
      </div>
    </div>
  );
}

function LaneTitleInput({
  editor,
  id,
  writable,
}: {
  readonly editor: Editor;
  readonly id: Id;
  readonly writable: boolean;
}): ReactNode {
  const text = useBoundText<HTMLInputElement>(editor, { nodeId: id, field: "title" }, { writable });
  return (
    <label style={labelCss}>
      <span>Title</span>
      <Input key={text.key} ref={text.ref} defaultValue={text.value} readOnly={!writable} />
      {text.problem && <span role="alert">{text.problem}</span>}
    </label>
  );
}
