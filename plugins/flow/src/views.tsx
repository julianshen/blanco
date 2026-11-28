import type { ReactNode } from "react";
import type { ShapeViewProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import { laneTitle, responsibleRoleOf, stepLabel } from "./flow-data";

const stepKindLabel: Readonly<Record<string, string>> = {
  "blanco.flow.activity": "Activity",
  "blanco.flow.decision": "Decision",
  "blanco.flow.end": "End",
};

export function FlowLaneView({ node }: ShapeViewProps): ReactNode {
  const role = responsibleRoleOf(node);
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.link"] }}>Lane</span>
      <strong>{laneTitle(node)}</strong>
      {role && (
        <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
          Role: {role}
        </span>
      )}
    </div>
  );
}

export function FlowStepView({ node }: ShapeViewProps): ReactNode {
  const role = responsibleRoleOf(node);
  return (
    <div style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        {stepKindLabel[node.type] ?? "Step"}
      </span>
      <strong>{stepLabel(node)}</strong>
      {role && (
        <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
          {role}
        </span>
      )}
    </div>
  );
}
