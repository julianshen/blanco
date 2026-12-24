import { useState, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, Op, Scene, SceneEdge, SceneNode } from "@blanco/model";
import {
  Input,
  Select,
  resolveBoundTarget,
  useBoundConfirmation,
  useBoundField,
  useBoundText,
  type PanelProps,
} from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import {
  CONNECT,
  boundariesOf,
  boundaryName,
  canEdit,
  componentsOf,
  connectInput,
  endpointLabel,
  fieldInput,
  iconKind,
  incomingLinks,
  isBoundary,
  isComponent,
  linkLabel,
  nodeName,
  outgoingLinks,
} from "./arch-data";
import { useScene, useStatus } from "./scene-hooks";
import { controlsCss } from "./styles";

function NodeNameInput({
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
    { nodeId: nodeId, field: "name" },
    { writable, idleMs: 0 },
  );
  return (
    <label style={labelCss}>
      <span>Name</span>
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

function EventField({
  editor,
  edgeId,
  writable,
}: {
  readonly editor: Editor;
  readonly edgeId: Id;
  readonly writable: boolean;
}): ReactNode {
  const field = useBoundField(
    editor,
    { target: "edge", id: edgeId, path: ["event"] },
    { writable },
  );
  return (
    <>
      <Input
        type="text"
        key={field.key}
        aria-label={`Event for ${edgeId}`}
        placeholder="Event name"
        {...field.input}
      />
      {field.problem && <p role="alert">{field.problem}</p>}
    </>
  );
}

function ConnectPanel({
  editor,
  scene,
  source,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly source: SceneNode;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const confirmation = useBoundConfirmation(editor, source.id);
  const open = confirmation.pending;
  const [fromPort, setFromPort] = useState<"out" | "io">("out");
  const [toNodeId, setToNodeId] = useState<Id>("");
  const [toPort, setToPort] = useState<"in" | "io">("in");
  const [protocol, setProtocol] = useState("");
  const [event, setEvent] = useState("");

  const targets = componentsOf(scene).filter((n) => n.id !== source.id);
  const selectedTarget = resolveBoundTarget(scene, toNodeId, isComponent)?.id ?? "";

  const submitConnect = (): void => {
    const target = resolveBoundTarget(editor.session.snapshot().scene, toNodeId, isComponent);
    if (!target) {
      report("The chosen target is no longer available. Choose another component.");
      return;
    }
    confirmation.confirm((id) => {
      createLink(id, target.id);
    });
  };

  const createLink = (sourceId: Id, targetId: Id): void => {
    const res = editor.execute(
      CONNECT,
      connectInput(
        { nodeId: sourceId, portId: fromPort },
        { nodeId: targetId, portId: toPort },
        {
          ...(protocol.trim() ? { protocol: protocol.trim() } : {}),
          ...(event.trim() ? { event: event.trim() } : {}),
        },
      ),
      "toolbar",
    );
    if (!res.ok) {
      confirmation.open();
      report(res.problem.message);
      return;
    }
    report("");
    setProtocol("");
    setEvent("");
    void res.value.receipt?.settled.then((settled) => {
      if (!settled.ok) {
        confirmation.open();
        report(settled.problem.message);
      }
    });
  };

  return (
    <div style={{ display: "grid", gap: size.space["2"] }}>
      <button
        type="button"
        disabled={!writable || targets.length === 0}
        aria-expanded={open}
        onClick={() => {
          if (open) confirmation.cancel();
          else if (confirmation.open()) {
            setToNodeId(targets[0]?.id ?? "");
            setFromPort("out");
            setToPort("in");
            setProtocol("");
            setEvent("");
          }
          report("");
        }}
      >
        Connect endpoints
      </button>
      {confirmation.problem && <p role="alert">{confirmation.problem}</p>}
      {open && (
        <div
          role="group"
          aria-label="Connect endpoints"
          data-blanco-pending-text={
            protocol !== "" ||
            event !== "" ||
            fromPort !== "out" ||
            toPort !== "in" ||
            toNodeId !== (targets[0]?.id ?? "")
          }
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["2"],
            border: `1px solid ${color["border.default"]}`,
            borderRadius: size.radius.sm,
          }}
        >
          <label style={labelCss}>
            <span>Source port</span>
            <Select
              value={fromPort}
              onChange={(e) => {
                setFromPort(e.currentTarget.value === "io" ? "io" : "out");
              }}
            >
              <option value="out">out</option>
              <option value="io">io</option>
            </Select>
          </label>
          <label style={labelCss}>
            <span>Target component</span>
            <Select
              value={selectedTarget}
              onChange={(e) => {
                setToNodeId(e.currentTarget.value);
              }}
            >
              <option value="">Choose a target component</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {nodeName(t)}
                </option>
              ))}
            </Select>
          </label>
          <label style={labelCss}>
            <span>Target port</span>
            <Select
              value={toPort}
              onChange={(e) => {
                setToPort(e.currentTarget.value === "io" ? "io" : "in");
              }}
            >
              <option value="in">in</option>
              <option value="io">io</option>
            </Select>
          </label>
          <label style={labelCss}>
            <span>Protocol</span>
            <Input
              type="text"
              value={protocol}
              placeholder="e.g. HTTP, AMQP"
              onChange={(e) => {
                setProtocol(e.currentTarget.value);
              }}
            />
          </label>
          <label style={labelCss}>
            <span>Event</span>
            <Input
              type="text"
              value={event}
              placeholder="e.g. image.ready"
              onChange={(e) => {
                setEvent(e.currentTarget.value);
              }}
            />
          </label>
          {toNodeId && !selectedTarget && (
            <p role="alert">The chosen target is no longer available.</p>
          )}
          <button type="button" disabled={!selectedTarget || !writable} onClick={submitConnect}>
            Create link
          </button>
        </div>
      )}
    </div>
  );
}

function DeleteComponentPanel({
  editor,
  scene,
  node,
  affectedLinks,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly scene: Scene;
  readonly node: SceneNode;
  readonly affectedLinks: readonly SceneEdge[];
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const confirmation = useBoundConfirmation(editor, node.id, (live) =>
    live.edges.filter((edge) =>
      [edge.a, edge.b].some((end) => end.kind === "bound" && end.target === node.id),
    ),
  );
  const confirming = confirmation.pending;
  const [dispositions, setDispositions] = useState<Record<Id, "remove-edge" | "free-endpoint">>({});

  const dispositionOf = (edgeId: Id): "remove-edge" | "free-endpoint" =>
    dispositions[edgeId] ?? "remove-edge";

  const performDelete = (id: Id): void => {
    const ops: Op[] = [];
    for (const edge of affectedLinks) {
      const disp = dispositionOf(edge.id);
      if (disp === "remove-edge") {
        ops.push({ op: "edge.remove", id: edge.id });
      } else {
        ops.push({
          op: "field.set",
          target: "edge",
          id: edge.id,
          path: ["dispositions"],
          value: { [id]: "free-endpoint" },
        });
      }
    }
    ops.push({ op: "node.remove", id });
    const res = editor.session.submit(ops, { description: "Delete architecture component" });
    if (!res.ok) {
      report(res.problem.message);
      return;
    }
    report("");
    editor.execute("core.select.set", { ids: [] }, "host");
  };

  return (
    <div style={{ display: "grid", gap: size.space["2"] }}>
      <button
        type="button"
        disabled={!writable}
        onClick={() => {
          if (confirming) confirmation.cancel();
          else if (confirmation.open()) {
            setDispositions({});
            if (affectedLinks.length === 0) confirmation.confirm(performDelete);
          }
        }}
      >
        Delete component
      </button>
      {confirmation.problem && <p role="alert">{confirmation.problem}</p>}
      {confirming && affectedLinks.length > 0 && (
        <div
          role="group"
          aria-label="Affected dependencies"
          data-blanco-pending-text={Object.keys(dispositions).length > 0}
          style={{
            display: "grid",
            gap: size.space["2"],
            padding: size.space["2"],
            background: color["surface.warningSubtle"],
            borderRadius: size.radius.sm,
          }}
        >
          <strong>Affected dependencies ({affectedLinks.length})</strong>
          {affectedLinks.map((edge) => (
            <label key={edge.id} style={labelCss}>
              <span>
                {endpointLabel(scene, edge.a)} → {endpointLabel(scene, edge.b)} ({linkLabel(edge)})
              </span>
              <Select
                value={dispositionOf(edge.id)}
                onChange={(e) => {
                  const val =
                    e.currentTarget.value === "free-endpoint" ? "free-endpoint" : "remove-edge";
                  setDispositions((prev) => ({ ...prev, [edge.id]: val }));
                }}
              >
                <option value="remove-edge">Remove link</option>
                <option value="free-endpoint">Leave unbound</option>
              </Select>
            </label>
          ))}
          <div style={{ display: "flex", gap: size.space["2"] }}>
            <button
              type="button"
              disabled={!writable}
              onClick={() => {
                confirmation.confirm(performDelete);
              }}
            >
              Confirm delete
            </button>
            <button
              type="button"
              onClick={() => {
                confirmation.cancel();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shared sidebar and phone sheet inspector for U-04 architecture nodes. */
export function ArchitectureNodeInspector({ editor, selection }: PanelProps): ReactNode {
  const scene = useScene(editor);
  const status = useStatus(editor);
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState("");

  const node =
    selection.length === 1
      ? scene.nodes.find((n) => n.id === selection[0] && (isComponent(n) || isBoundary(n)))
      : undefined;

  const searchable = componentsOf(scene).filter((c) =>
    query.trim() ? nodeName(c).toLowerCase().includes(query.trim().toLowerCase()) : false,
  );

  if (!node) return null;

  const writable = canEdit(editor, node.id) && status !== "read-only";
  const boundaries = boundariesOf(scene);
  const incoming = incomingLinks(scene, node.id);
  const outgoing = outgoingLinks(scene, node.id);
  const affectedLinks = [...new Map([...incoming, ...outgoing].map((e) => [e.id, e])).values()];

  const setField = (target: "node" | "edge", id: Id, path: readonly string[], value: string) => {
    const res = editor.execute("core.field.set", fieldInput(target, id, path, value), "toolbar");
    if (!res.ok) setProblem(res.problem.message);
    else setProblem("");
  };

  const moveBoundary = (nextParentId: Id | null): void => {
    if (nextParentId === node.parentId) return;
    const res = editor.session.submit(
      [
        {
          op: "node.place",
          id: node.id,
          parentId: nextParentId,
          order: node.order,
          pose: node.pose,
        },
      ],
      { description: "Move to boundary" },
    );
    if (!res.ok) setProblem(res.problem.message);
    else setProblem("");
  };

  return (
    <div
      data-arch-ui=""
      style={{ display: "grid", gap: size.space["3"], fontSize: typography.body.size }}
    >
      <style>{controlsCss}</style>
      <label style={labelCss}>
        <span>Search services</span>
        <Input
          type="search"
          aria-label="Search services"
          placeholder="Jump to service, queue, worker…"
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
          }}
        />
      </label>
      {searchable.length > 0 && (
        <div
          role="group"
          aria-label="Matching services"
          style={{ display: "grid", gap: size.space["1"] }}
        >
          {searchable.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                editor.execute("core.select.set", { ids: [c.id] }, "toolbar");
                setQuery("");
              }}
            >
              {nodeName(c)} ({boundaryName(scene, c.parentId)})
            </button>
          ))}
        </div>
      )}
      <NodeNameInput editor={editor} nodeId={node.id} writable={writable} />
      {isComponent(node) && (
        <>
          <label style={labelCss}>
            <span>Icon</span>
            <Select
              value={iconKind(node)}
              disabled={!writable}
              onChange={(e) => {
                setField("node", node.id, ["icon"], e.currentTarget.value);
              }}
            >
              <option value="service">Service</option>
              <option value="database">Database</option>
              <option value="queue">Queue</option>
              <option value="worker">Worker</option>
            </Select>
          </label>
          <label style={labelCss}>
            <span>Boundary</span>
            <Select
              value={node.parentId ?? ""}
              disabled={!writable}
              onChange={(e) => {
                moveBoundary(e.currentTarget.value || null);
              }}
            >
              <option value="">Top level</option>
              {boundaries.map((b) => (
                <option key={b.id} value={b.id}>
                  {nodeName(b)}
                </option>
              ))}
            </Select>
          </label>
          <div style={labelCss}>
            <span>Inputs ({incoming.length})</span>
            {incoming.length === 0 ? (
              <span style={{ color: color["text.secondary"] }}>None</span>
            ) : (
              incoming.map((edge) => (
                <div key={edge.id} style={{ display: "grid", gap: size.space["1"] }}>
                  <span style={{ fontSize: typography.caption.size }}>
                    {endpointLabel(scene, edge.a)} → {nodeName(node)}
                  </span>
                  <EventField editor={editor} edgeId={edge.id} writable={writable} />
                </div>
              ))
            )}
          </div>
          <div style={labelCss}>
            <span>Outputs ({outgoing.length})</span>
            {outgoing.length === 0 ? (
              <span style={{ color: color["text.secondary"] }}>None</span>
            ) : (
              outgoing.map((edge) => (
                <div key={edge.id} style={{ display: "grid", gap: size.space["1"] }}>
                  <span style={{ fontSize: typography.caption.size }}>
                    {nodeName(node)} → {endpointLabel(scene, edge.b)} ({linkLabel(edge)})
                  </span>
                </div>
              ))
            )}
          </div>
          <ConnectPanel
            editor={editor}
            scene={scene}
            source={node}
            writable={writable}
            report={setProblem}
          />
          <DeleteComponentPanel
            editor={editor}
            scene={scene}
            node={node}
            affectedLinks={affectedLinks}
            writable={writable}
            report={setProblem}
          />
        </>
      )}
      {isBoundary(node) && (
        <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
          Boundary members: {componentsOf(scene, node.id).length}
        </span>
      )}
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
