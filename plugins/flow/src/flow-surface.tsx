import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { useGesture } from "@blanco/react";
import type { Id, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import {
  DECISION,
  EDGE,
  SET_LANE,
  canEdit,
  decisionWarnings,
  edgeCondition,
  flowEdgesOf,
  laneIdOf,
  laneTitle,
  lanesOf,
  responsibleRoleOf,
  setLaneInput,
  stepLabel,
  stepsOf,
} from "./flow-data";
import { useScene, useView } from "./scene-hooks";
import { controlsCss } from "./styles";

interface DragSource {
  readonly kind: "move" | "connect";
  readonly id: Id;
}
interface DragPreview {
  readonly kind: DragSource["kind"];
  readonly id: Id;
}

function laneAt(root: HTMLElement, point: Pick<PointerEvent, "clientX" | "clientY">): Id | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-flow-lane]");
  const id = el?.dataset["flowLane"];
  return el && id && root.contains(el) ? id : null;
}

function stepAt(root: HTMLElement, point: Pick<PointerEvent, "clientX" | "clientY">): Id | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-flow-step]");
  const id = el?.dataset["flowStep"];
  return el && id && root.contains(el) ? id : null;
}

/** [draft] Interactive swimlane flowchart surface with lane drag, port connect, and branch labels. */
export function FlowChartSurface({ editor }: { readonly editor: Editor }): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const rootRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState("");
  const lanes = lanesOf(scene);
  const edges = flowEdgesOf(scene);
  const gesture = useGesture<DragSource, DragPreview>(editor, {
    threshold: 6,
    preview(source, event) {
      const root = rootRef.current;
      if (!root) return null;
      const id = source.kind === "move" ? laneAt(root, event) : stepAt(root, event);
      return id ? { kind: source.kind, id } : null;
    },
    commit(source, event, live) {
      const root = rootRef.current;
      const step = stepsOf(live).find(({ id }) => id === source.id);
      if (!root || !step || !canEdit(editor, source.id)) return;
      if (source.kind === "move") {
        const target = laneAt(root, event);
        if (!target || target === laneIdOf(step) || !lanesOf(live).some(({ id }) => id === target))
          return;
        const result = editor.execute(SET_LANE, setLaneInput(source.id, target), "host");
        setProblem(result.ok ? "" : result.problem.message);
      } else {
        const target = stepAt(root, event);
        if (!target || target === source.id || !stepsOf(live).some(({ id }) => id === target))
          return;
        const result = editor.execute(
          "core.edge.connect",
          {
            type: EDGE,
            a: { kind: "bound", target: source.id, portId: "out", fallback: { x: 0, y: 0 } },
            b: { kind: "bound", target, portId: "in", fallback: { x: 0, y: 0 } },
          },
          "host",
        );
        setProblem(result.ok ? "" : result.problem.message);
      }
    },
  });
  const dropLaneId = gesture.preview?.kind === "move" ? gesture.preview.id : null;
  const dropStepId = gesture.preview?.kind === "connect" ? gesture.preview.id : null;
  const startMove = (step: SceneNode, event: PointerEvent<HTMLButtonElement>): void => {
    if (canEdit(editor, step.id)) gesture.start(event, { kind: "move", id: step.id });
  };
  const startConnect = (id: Id, event: PointerEvent<HTMLButtonElement>): void => {
    if (canEdit(editor, id)) gesture.start(event, { kind: "connect", id });
  };

  const nameOf = (id: Id | undefined): string => {
    if (!id) return "Unconnected";
    const found = scene.nodes.find((n) => n.id === id);
    return found ? stepLabel(found) : id;
  };

  return (
    <section
      ref={rootRef}
      data-flow-ui=""
      aria-label="Swimlane flowchart"
      {...gesture.handlers}
      style={{ display: "grid", gap: size.space["3"], alignItems: "start" }}
    >
      <style>{controlsCss}</style>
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
      {lanes.map((lane) => {
        const steps = stepsOf(scene, lane.id);
        const isTarget = dropLaneId === lane.id;
        return (
          <section
            key={lane.id}
            data-flow-lane={lane.id}
            data-flow-drop-target={isTarget ? "true" : undefined}
            aria-label={laneTitle(lane)}
            style={{
              display: "grid",
              gridTemplateColumns: "140px 1fr",
              gap: size.space["3"],
              padding: size.space["3"],
              borderRadius: size.radius.md,
              border: `2px solid ${isTarget ? color["action.primary"] : color["border.default"]}`,
              background: isTarget ? color["surface.primarySubtle"] : color["surface.panel"],
              alignItems: "center",
            }}
          >
            <div style={{ display: "grid", gap: size.space["1"] }}>
              <button
                type="button"
                aria-pressed={selection.includes(lane.id)}
                onClick={() => {
                  editor.execute("core.select.set", { ids: [lane.id] }, "host");
                }}
                style={{ textAlign: "start" }}
              >
                <strong>{laneTitle(lane)}</strong>
              </button>
              {responsibleRoleOf(lane) && (
                <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
                  Role: {responsibleRoleOf(lane)}
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["3"] }}>
              {steps.map((step) => {
                const selected = selection.includes(step.id);
                const warnings = decisionWarnings(scene, step);
                const isDropTarget = dropStepId === step.id;
                return (
                  <div
                    key={step.id}
                    style={{
                      display: "grid",
                      gap: size.space["1"],
                      padding: size.space["2"],
                      borderRadius: size.radius.sm,
                      border: `2px solid ${
                        isDropTarget || selected ? color["action.primary"] : color["border.default"]
                      }`,
                      background: color["surface.canvas"],
                    }}
                  >
                    <button
                      type="button"
                      data-flow-step={step.id}
                      aria-pressed={selected}
                      onPointerDown={(event) => {
                        startMove(step, event);
                      }}
                      onClick={() => {
                        editor.execute("core.select.set", { ids: [step.id] }, "host");
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: color["text.primary"],
                        textAlign: "left",
                        padding: 0,
                        cursor: "grab",
                        display: "grid",
                        gap: size.space["1"],
                      }}
                    >
                      <span
                        style={{
                          fontSize: typography.caption.size,
                          color: color["text.secondary"],
                        }}
                      >
                        {step.type === DECISION ? "Decision" : "Step"}
                        {responsibleRoleOf(step) ? ` · ${responsibleRoleOf(step)}` : ""}
                      </span>
                      <strong>{stepLabel(step)}</strong>
                    </button>
                    {warnings.length > 0 && (
                      <span
                        style={{
                          fontSize: typography.caption.size,
                          color: color["text.warning"],
                        }}
                      >
                        {warnings[0]}
                      </span>
                    )}
                    <button
                      type="button"
                      data-flow-out={step.id}
                      aria-label={`Out, connect from ${stepLabel(step)}`}
                      onPointerDown={(event) => {
                        startConnect(step.id, event);
                      }}
                      style={{
                        fontSize: typography.caption.size,
                        paddingInline: size.space["2"],
                        border: `1px solid ${color["border.default"]}`,
                        background: color["surface.panel"],
                        color: color["text.secondary"],
                        justifySelf: "start",
                      }}
                    >
                      out →
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      <section
        aria-label="Flow transitions"
        style={{
          display: "grid",
          gap: size.space["1"],
          padding: size.space["3"],
          borderRadius: size.radius.md,
          border: `1px solid ${color["border.default"]}`,
          background: color["surface.panel"],
        }}
      >
        <strong>Transitions ({edges.length})</strong>
        {edges.map((edge) => (
          <span key={edge.id} style={{ fontSize: typography.caption.size }}>
            {nameOf(edge.a.kind === "bound" ? edge.a.target : undefined)} →{" "}
            {nameOf(edge.b.kind === "bound" ? edge.b.target : undefined)}
            {edgeCondition(edge) ? ` (${edgeCondition(edge)})` : ""}
          </span>
        ))}
      </section>
    </section>
  );
}
