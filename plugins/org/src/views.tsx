import type { ReactNode } from "react";
import { useEditor, type ShapeViewProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import { departmentIdOf, departmentName, personIdOf, personName, positionTitle } from "./org-data";
import { useScene } from "./scene-hooks";

export function OrgDepartmentView({ node }: ShapeViewProps): ReactNode {
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        Department
      </span>
      <strong>{node.texts["name"] ?? "Department"}</strong>
    </div>
  );
}

export function OrgPersonView({ node }: ShapeViewProps): ReactNode {
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        Person
      </span>
      <strong>{node.texts["name"] ?? "Person"}</strong>
    </div>
  );
}

export function OrgPositionView({ node }: ShapeViewProps): ReactNode {
  const scene = useScene(useEditor());
  const department = departmentName(scene, departmentIdOf(node));
  const personId = personIdOf(node);
  const person = personName(scene, personId);
  return (
    <div style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      <strong>{positionTitle(node)}</strong>
      <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
        {department}
      </span>
      <span
        style={{
          fontSize: typography.caption.size,
          color: personId ? color["text.primary"] : color["text.warning"],
          background: personId ? color["surface.primarySubtle"] : color["surface.warningSubtle"],
          paddingInline: size.space["2"],
          borderRadius: size.radius.pill,
          justifySelf: "start",
        }}
      >
        {person}
      </span>
    </div>
  );
}
