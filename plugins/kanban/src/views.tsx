import type { ReactNode } from "react";
import type { SceneNode } from "@blanco/model";
import { useEditor, type ShapeViewProps } from "@blanco/react";
import { color, size, type as typography } from "@blanco/theme";
import { CARD, children, stringProp, tagsOf } from "./kanban-data";
import { useScene } from "./scene-hooks";

export function KanbanBoardView({ node }: ShapeViewProps): ReactNode {
  return (
    <h2
      style={{
        margin: 0,
        fontSize: typography.heading.size,
        fontWeight: typography.bodyStrong.weight,
        lineHeight: typography.heading.lineHeight,
      }}
    >
      {node.texts["title"]}
    </h2>
  );
}

export function ColumnHeader({
  node,
  count,
}: {
  readonly node: SceneNode;
  readonly count: number;
}): ReactNode {
  const limit = node.props["wipLimit"];
  const exceeded = typeof limit === "number" && count > limit;
  return (
    <header style={{ display: "grid", gap: size.space["1"], padding: size.space["2"] }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: size.space["1"],
          fontWeight: typography.bodyStrong.weight,
        }}
      >
        <span>{node.texts["title"]}</span>
        <span
          aria-label="Work in progress"
          style={{ color: exceeded ? color["text.warning"] : color["text.secondary"] }}
        >
          {typeof limit === "number" ? `${String(count)} / ${String(limit)}` : count}
        </span>
      </div>
      {exceeded && (
        <span
          style={{
            color: color["text.warning"],
            background: color["surface.warningSubtle"],
            padding: size.space["1"],
            borderRadius: size.radius.sm,
            fontSize: typography.caption.size,
          }}
        >
          WIP limit exceeded
        </span>
      )}
    </header>
  );
}

export function KanbanColumnView({ node }: ShapeViewProps): ReactNode {
  const scene = useScene(useEditor());
  return <ColumnHeader node={node} count={children(scene, node.id, CARD).length} />;
}

export function KanbanCardMeta({ node }: { readonly node: SceneNode }): ReactNode {
  const assignee = stringProp(node, "assignee");
  const deadline = stringProp(node, "deadline");
  const tags = tagsOf(node);
  if (!assignee && !deadline && tags.length === 0) return null;
  return (
    <span style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      {(assignee || deadline) && (
        <span
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: size.space["2"],
            color: color["text.secondary"],
            fontSize: typography.caption.size,
          }}
        >
          {assignee && <span>{assignee}</span>}
          {deadline && <span>{deadline}</span>}
        </span>
      )}
      {tags.length > 0 && (
        <span style={{ display: "flex", flexWrap: "wrap", gap: size.space["1"] }}>
          {[...new Set(tags)].map((tag) => (
            <span
              key={tag}
              style={{
                paddingInline: size.space["2"],
                borderRadius: size.radius.pill,
                fontSize: typography.caption.size,
                background: color["surface.primarySubtle"],
                color: color["text.link"],
              }}
            >
              {tag}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

export function KanbanCardView({ node }: ShapeViewProps): ReactNode {
  const task = stringProp(node, "taskId").trim();
  const title = (node.texts["title"] ?? "").trim();
  const fallbackTitle = !task && !title ? "Untitled card" : title;
  return (
    <span style={{ display: "grid", gap: size.space["1"], overflowWrap: "anywhere" }}>
      {task && (
        <span style={{ color: color["text.secondary"], fontSize: typography.caption.size }}>
          {task}{" "}
        </span>
      )}
      <strong>{fallbackTitle}</strong>
      <KanbanCardMeta node={node} />
    </span>
  );
}
