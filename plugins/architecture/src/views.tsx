import type { ReactNode } from "react";
import type { ShapeViewProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import { iconKind, nodeName } from "./arch-data";

const iconLabels: Readonly<Record<string, string>> = {
  service: "Service",
  database: "Database",
  queue: "Queue",
  worker: "Worker",
  boundary: "Boundary",
};

export function ArchComponentView({ node }: ShapeViewProps): ReactNode {
  const kind = iconKind(node);
  return (
    <div style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      <span
        style={{
          fontSize: typography.caption.size,
          color: color["text.secondary"],
        }}
      >
        {iconLabels[kind] ?? kind}
      </span>
      <strong>{nodeName(node)}</strong>
    </div>
  );
}

export function ArchBoundaryView({ node }: ShapeViewProps): ReactNode {
  return (
    <div style={{ display: "grid", gap: size.space["1"] }}>
      <span style={{ fontSize: typography.caption.size, color: color["text.link"] }}>Boundary</span>
      <strong>{nodeName(node)}</strong>
    </div>
  );
}
