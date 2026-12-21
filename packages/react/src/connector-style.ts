import {
  connectorDefaults,
  type ConnectorStyleField,
  type Problem,
  type SceneEdge,
} from "@blanco/model";
import type { Editor } from "@blanco/editor";

/** Only a selection made entirely of known connectors can share connector controls. */
export function selectedConnectors(
  edges: readonly SceneEdge[],
  ids: readonly string[],
): readonly SceneEdge[] {
  if (!ids.length) return [];
  const selected = new Set(ids);
  const matches = edges.filter(
    (edge) => selected.has(edge.id) && edge.type === "core.connector" && edge.v === 1,
  );
  return matches.length === selected.size ? matches : [];
}

export function commonConnectorValue(
  edges: readonly SceneEdge[],
  field: ConnectorStyleField,
): string | undefined {
  const first = edges[0]?.props[field] ?? connectorDefaults[field];
  return typeof first === "string" &&
    edges.every((edge) => (edge.props[field] ?? connectorDefaults[field]) === first)
    ? first
    : undefined;
}

/** One style choice, including a mixed selection, produces one undo record. */
export function applyConnectorStyle(
  editor: Editor,
  edges: readonly SceneEdge[],
  field: ConnectorStyleField,
  value: string,
  onProblem?: (problem: Problem) => void,
): void {
  const changes = edges.filter((edge) => (edge.props[field] ?? connectorDefaults[field]) !== value);
  if (!changes.length) return;
  const result = editor.session.submit(
    changes.map((edge) => ({ op: "field.set", target: "edge", id: edge.id, path: [field], value })),
    { description: "Change line style" },
  );
  if (!result.ok) onProblem?.(result.problem);
  else
    void result.value.settled.then((settled) => {
      if (!settled.ok) onProblem?.(settled.problem);
    });
}
