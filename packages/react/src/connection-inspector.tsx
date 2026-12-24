import { Input, Select } from "./ui/fields";
import { resolveConnectorEndpoints, type Editor } from "@blanco/editor";
import { applyTransform } from "@blanco/geometry";
import type { Endpoint, Id, Scene, SceneEdge, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import { useState, type CSSProperties, type ReactNode } from "react";
import { jsonEndpoint, nodeTransform } from "./phone-geometry";

interface EndpointDraft {
  readonly kind: Endpoint["kind"];
  readonly x: string;
  readonly y: string;
  readonly target: Id;
  readonly portId: string;
}

const fieldStyle: CSSProperties = {
  display: "grid",
  gap: size.space["1"],
  fontSize: typography.label.size,
  fontWeight: typography.label.weight,
  letterSpacing: `${String(typography.label.tracking)}em`,
  textTransform: "uppercase",
  color: color["text.secondary"],
};
const controlStyle: CSSProperties = {
  minHeight: size["target.min"],
  boxSizing: "border-box",
  background: color["surface.sunken"],
  border: `1px solid ${color["border.subtle"]}`,
  borderRadius: size.radius.sm,
  color: color["text.primary"],
  font: "inherit",
};

export function connectionName(edge: SceneEdge): string {
  const label = (edge.texts["label"] ?? "").trim();
  return label === "" ? "Connection" : label;
}

function fromEndpoint(endpoint: Endpoint): EndpointDraft {
  const point = endpoint.kind === "point" ? endpoint : endpoint.fallback;
  return {
    kind: endpoint.kind,
    x: String(point.x),
    y: String(point.y),
    target: endpoint.kind === "bound" ? endpoint.target : "",
    portId: endpoint.kind === "bound" ? endpoint.portId : "",
  };
}

function ports(editor: Editor, node: SceneNode, side: "out" | "in") {
  return (editor.shape(node.type)?.geometry.ports(node) ?? []).filter(
    ({ accepts }) => accepts === undefined || accepts === "both" || accepts === side,
  );
}

function resolveEndpoint(
  editor: Editor,
  scene: Scene,
  draft: EndpointDraft,
  side: "out" | "in",
): Endpoint | undefined {
  if (draft.kind === "point") {
    const x = Number(draft.x);
    const y = Number(draft.y);
    if (!draft.x.trim() || !draft.y.trim() || !Number.isFinite(x) || !Number.isFinite(y))
      return undefined;
    return { kind: "point", x, y };
  }
  const node = scene.nodes.find(({ id }) => id === draft.target);
  const port = node && ports(editor, node, side).find(({ id }) => id === draft.portId);
  if (!node || !port) return undefined;
  return {
    kind: "bound",
    target: node.id,
    portId: port.id,
    fallback: applyTransform(nodeTransform(scene.nodes, node.id), port.at),
  };
}

function EndpointFields({
  title,
  editor,
  scene,
  side,
  draft,
  edit,
}: {
  readonly title: "Start" | "End";
  readonly editor: Editor;
  readonly scene: Scene;
  readonly side: "out" | "in";
  readonly draft: EndpointDraft;
  readonly edit: (draft: EndpointDraft) => void;
}): ReactNode {
  const candidates = scene.nodes.filter((node) => ports(editor, node, side).length > 0);
  const node = candidates.find(({ id }) => id === draft.target);

  return (
    <fieldset style={{ display: "grid", minWidth: 0, gap: size.space["2"] }}>
      <legend>{title} endpoint</legend>
      <label style={fieldStyle}>
        {title} endpoint type
        <Select
          style={controlStyle}
          value={draft.kind}
          onChange={(event) => {
            edit({ ...draft, kind: event.currentTarget.value === "bound" ? "bound" : "point" });
          }}
        >
          <option value="point">Free point</option>
          <option value="bound">Object port</option>
        </Select>
      </label>
      {draft.kind === "bound" ? (
        <>
          <label style={fieldStyle}>
            {title} object
            <Select
              style={controlStyle}
              value={node?.id ?? ""}
              onChange={(event) => {
                edit({ ...draft, target: event.currentTarget.value, portId: "" });
              }}
            >
              <option value="">Choose an object</option>
              {candidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {editor.shape(item.type)?.accessibleName(item) ?? item.id}
                </option>
              ))}
            </Select>
          </label>
          <label style={fieldStyle}>
            {title} port
            <Select
              style={controlStyle}
              value={draft.portId}
              onChange={(event) => {
                edit({ ...draft, portId: event.currentTarget.value });
              }}
            >
              <option value="">Choose a port</option>
              {node &&
                ports(editor, node, side).map(({ id }) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
            </Select>
          </label>
        </>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: size.space["2"] }}>
          {(["x", "y"] as const).map((key) => (
            <label key={key} style={fieldStyle}>
              {title} {key.toUpperCase()}
              <Input
                type="number"
                step="any"
                value={draft[key]}
                style={{ ...controlStyle, minWidth: 0 }}
                onChange={(event) => {
                  edit({ ...draft, [key]: event.currentTarget.value });
                }}
              />
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** [draft] Edit both endpoints in one operation, using the latest edge body. */
export function ConnectionInspector({
  editor,
  scene,
  edge,
  writable,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly edge: SceneEdge;
  readonly writable: boolean;
}): ReactNode {
  const [start, setStart] = useState<EndpointDraft>();
  const [end, setEnd] = useState<EndpointDraft>();
  const [message, setMessage] = useState("");
  if (!writable)
    return <div style={{ padding: size.space["3"] }}>{connectionName(edge)} · View only</div>;

  const [displayStart, displayEnd] = resolveConnectorEndpoints(edge, (id) => {
    const node = scene.nodes.find((node) => node.id === id);
    const shape = node && editor.shape(node.type);
    return node && shape?.v === node.v
      ? { node, shape, world: nodeTransform(scene.nodes, id) }
      : undefined;
  });

  function apply(): void {
    const current = editor.session.snapshot().scene;
    const latest = current.edges.find(({ id }) => id === edge.id);
    if (!latest) return;
    const a = start ? resolveEndpoint(editor, current, start, "out") : latest.a;
    const b = end ? resolveEndpoint(editor, current, end, "in") : latest.b;
    if (!a || !b) {
      setMessage("Choose an object and port or enter finite coordinates.");
      return;
    }
    const result = editor.execute(
      "core.edge.reattach",
      {
        id: edge.id,
        a: jsonEndpoint(a),
        b: jsonEndpoint(b),
        pinStart: start !== undefined,
        pinEnd: end !== undefined,
      },
      "host",
    );
    if (!result.ok) {
      setMessage(result.problem.message);
      return;
    }
    setMessage("");
    setStart(undefined);
    setEnd(undefined);
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) setMessage(settled.problem.message);
    });
  }

  return (
    <form
      className="blanco-connection-inspector"
      data-blanco-pending-text={Boolean(start ?? end)}
      aria-label="Connection endpoints"
      noValidate
      style={{ display: "grid", gap: size.space["2"], padding: size.space["3"] }}
      onSubmit={(event) => {
        event.preventDefault();
        apply();
      }}
    >
      <EndpointFields
        title="Start"
        editor={editor}
        scene={scene}
        side="out"
        draft={start ?? fromEndpoint(displayStart)}
        edit={setStart}
      />
      <EndpointFields
        title="End"
        editor={editor}
        scene={scene}
        side="in"
        draft={end ?? fromEndpoint(displayEnd)}
        edit={setEnd}
      />
      {message && (
        <p role="alert" style={{ color: color["text.danger"] }}>
          {message}
        </p>
      )}
      <button
        type="submit"
        style={controlStyle}
        disabled={start === undefined && end === undefined}
      >
        Apply endpoints
      </button>
    </form>
  );
}
