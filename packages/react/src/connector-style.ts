import {
  connectorDefaults,
  type ConnectorStyleField,
  type Problem,
  type SceneEdge,
} from "@blanco/model";
import type { Editor } from "@blanco/editor";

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
  onProblem?: ((problem: Problem) => void) | undefined,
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
