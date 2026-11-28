import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { useGesture } from "@blanco/react";
import type { Id, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import {
  CONNECT,
  boundariesOf,
  canEdit,
  componentsOf,
  connectInput,
  endpointLabel,
  iconKind,
  linkLabel,
  linksOf,
  nodeName,
} from "./arch-data";
import { useScene, useView } from "./scene-hooks";
import { controlsCss } from "./styles";

type DragSource =
  | { readonly kind: "move"; readonly id: Id }
  | { readonly kind: "connect"; readonly id: Id; readonly portId: string };
type DragPreview =
  | { readonly kind: "move"; readonly id: Id }
  | {
      readonly kind: "connect";
      readonly endpoint: { readonly nodeId: Id; readonly portId: string };
    };

function boundaryAt(
  root: HTMLElement,
  point: Pick<PointerEvent, "clientX" | "clientY">,
): Id | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-arch-boundary]");
  const id = el?.dataset["archBoundary"];
  return el && id && root.contains(el) ? id : null;
}

function portAt(
  root: HTMLElement,
  point: Pick<PointerEvent, "clientX" | "clientY">,
): { readonly nodeId: Id; readonly portId: string } | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-arch-port]");
  const raw = el?.dataset["archPort"];
  if (!el || !raw || !root.contains(el)) return null;
  const [nodeId, portId] = raw.split(":");
  return nodeId && portId ? { nodeId, portId } : null;
}

/** [draft] Interactive architecture diagram surface with boundaries, ports, and links. */
export function ArchitectureBoardSurface({ editor }: { readonly editor: Editor }): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const rootRef = useRef<HTMLDivElement>(null);
  const [problem, setProblem] = useState("");
  const boundaries = boundariesOf(scene);
  const topComponents = componentsOf(scene, null);
  const links = linksOf(scene);

  const gesture = useGesture<DragSource, DragPreview>(editor, {
    threshold: 6,
    preview(source, event) {
      const root = rootRef.current;
      if (!root) return null;
      if (source.kind === "move") {
        const id = boundaryAt(root, event);
        return id ? { kind: "move", id } : null;
      }
      const endpoint = portAt(root, event);
      return endpoint ? { kind: "connect", endpoint } : null;
    },
    commit(source, event, live) {
      const root = rootRef.current;
      const node = componentsOf(live).find(({ id }) => id === source.id);
      if (!root || !node || !canEdit(editor, source.id)) return;
      if (source.kind === "move") {
        const parentId = boundaryAt(root, event);
        if (
          !parentId ||
          parentId === node.parentId ||
          !boundariesOf(live).some(({ id }) => id === parentId)
        )
          return;
        const result = editor.session.submit(
          [{ op: "node.place", id: node.id, parentId, order: node.order, pose: node.pose }],
          { description: "Move to boundary" },
        );
        setProblem(result.ok ? "" : result.problem.message);
      } else {
        const endpoint = portAt(root, event);
        if (!endpoint || (endpoint.nodeId === source.id && endpoint.portId === source.portId))
          return;
        const result = editor.execute(
          CONNECT,
          connectInput({ nodeId: source.id, portId: source.portId }, endpoint),
          "host",
        );
        setProblem(result.ok ? "" : result.problem.message);
      }
    },
  });
  const dropBoundaryId = gesture.preview?.kind === "move" ? gesture.preview.id : null;
  const dropPort = gesture.preview?.kind === "connect" ? gesture.preview.endpoint : null;

  const renderNodeCard = (node: SceneNode): ReactNode => {
    const selected = selection.includes(node.id);
    const kind = iconKind(node);
    return (
      <div
        key={node.id}
        style={{
          display: "grid",
          gap: size.space["2"],
          padding: size.space["2"],
          borderRadius: size.radius.sm,
          border: `2px solid ${selected ? color["action.primary"] : color["border.default"]}`,
          background: color["surface.canvas"],
        }}
      >
        <button
          type="button"
          data-arch-node={node.id}
          aria-pressed={selected}
          onPointerDown={(event) => {
            if (canEdit(editor, node.id)) gesture.start(event, { kind: "move", id: node.id });
          }}
          onClick={() => {
            editor.execute("core.select.set", { ids: [node.id] }, "host");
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
          <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
            {kind}
          </span>
          <strong>{nodeName(node)}</strong>
        </button>
        <div style={{ display: "flex", gap: size.space["1"] }}>
          {(["in", "out", "io"] as const).map((portId) => {
            const isTarget = dropPort?.nodeId === node.id && dropPort.portId === portId;
            return (
              <button
                key={portId}
                type="button"
                data-arch-port={`${node.id}:${portId}`}
                data-arch-port-target={isTarget ? "true" : undefined}
                aria-label={`${nodeName(node)} ${portId} port`}
                onPointerDown={(event) => {
                  if (canEdit(editor, node.id))
                    gesture.start(event, { kind: "connect", id: node.id, portId });
                }}
                style={{
                  fontSize: typography.caption.size,
                  paddingInline: size.space["2"],
                  border: `1px solid ${isTarget ? color["action.primary"] : color["border.default"]}`,
                  background: isTarget ? color["surface.primarySubtle"] : color["surface.panel"],
                  color: color["text.secondary"],
                }}
              >
                {portId}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section
      ref={rootRef}
      data-arch-ui=""
      aria-label="Architecture diagram"
      {...gesture.handlers}
      style={{ display: "grid", gap: size.space["4"], alignItems: "start" }}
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
      <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["4"], alignItems: "start" }}>
        {boundaries.map((boundary) => {
          const members = componentsOf(scene, boundary.id);
          const isTarget = dropBoundaryId === boundary.id;
          return (
            <section
              key={boundary.id}
              data-arch-boundary={boundary.id}
              data-arch-drop-target={isTarget ? "true" : undefined}
              aria-label={nodeName(boundary)}
              style={{
                display: "grid",
                gap: size.space["3"],
                minWidth: 260,
                padding: size.space["3"],
                borderRadius: size.radius.md,
                border: `2px solid ${isTarget ? color["action.primary"] : color["border.default"]}`,
                background: isTarget ? color["surface.primarySubtle"] : color["surface.panel"],
              }}
            >
              <strong>{nodeName(boundary)}</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["2"] }}>
                {members.map(renderNodeCard)}
              </div>
            </section>
          );
        })}
      </div>
      {topComponents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["3"] }}>
          {topComponents.map(renderNodeCard)}
        </div>
      )}
      <section
        aria-label="Dependencies"
        style={{
          display: "grid",
          gap: size.space["1"],
          padding: size.space["3"],
          borderRadius: size.radius.md,
          border: `1px solid ${color["border.default"]}`,
          background: color["surface.panel"],
        }}
      >
        <strong>Dependencies ({links.length})</strong>
        {links.map((edge) => (
          <span key={edge.id} style={{ fontSize: typography.caption.size }}>
            {endpointLabel(scene, edge.a)} → {endpointLabel(scene, edge.b)} · {linkLabel(edge)}
          </span>
        ))}
      </section>
    </section>
  );
}
