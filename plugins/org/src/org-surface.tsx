import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import { useGesture } from "@blanco/react";
import type { Id, Scene, SceneNode } from "@blanco/model";
import { color, size, type as typography } from "@blanco/theme";
import {
  REPARENT,
  canEdit,
  departmentIdOf,
  departmentName,
  departmentsOf,
  directReports,
  managerIdOf,
  managerName,
  peopleOf,
  personIdOf,
  personName,
  positionTitle,
  reparentInput,
  subtreeIds,
  wouldCreateCycle,
} from "./org-data";
import { useScene, useView } from "./scene-hooks";
import { controlsCss } from "./styles";

function targetPositionAt(
  root: HTMLElement,
  point: Pick<PointerEvent, "clientX" | "clientY">,
  sourceId: Id,
): Id | null {
  const el = root.ownerDocument
    .elementFromPoint(point.clientX, point.clientY)
    ?.closest<HTMLElement>("[data-org-position]");
  const id = el?.dataset["orgPosition"];
  if (!el || !id || id === sourceId || !root.contains(el)) return null;
  return id;
}

function TreeNode({
  scene,
  node,
  selection,
  collapsed,
  previewSubtree,
  dropTargetId,
  onToggleCollapse,
  onSelect,
  onPointerDown,
}: {
  readonly scene: Scene;
  readonly node: SceneNode;
  readonly selection: readonly Id[];
  readonly collapsed: ReadonlySet<Id>;
  readonly previewSubtree: ReadonlySet<Id> | null;
  readonly dropTargetId: Id | null;
  readonly onToggleCollapse: (id: Id) => void;
  readonly onSelect: (id: Id) => void;
  readonly onPointerDown: (node: SceneNode, event: PointerEvent<HTMLButtonElement>) => void;
}): ReactNode {
  const reports = directReports(scene, node.id);
  const isCollapsed = collapsed.has(node.id);
  const isSelected = selection.includes(node.id);
  const inSubtreePreview = previewSubtree?.has(node.id) ?? false;
  const isDropTarget = dropTargetId === node.id;
  const dept = departmentName(scene, departmentIdOf(node));
  const personId = personIdOf(node);
  const person = personName(scene, personId);

  return (
    <div
      style={{
        display: "grid",
        justifyItems: "center",
        gap: size.space["3"],
      }}
    >
      <div style={{ display: "grid", gap: size.space["1"], justifyItems: "center" }}>
        <button
          type="button"
          data-org-position={node.id}
          data-org-subtree-preview={inSubtreePreview ? "true" : undefined}
          data-org-drop-target={isDropTarget ? "true" : undefined}
          aria-pressed={isSelected}
          onPointerDown={(event) => {
            onPointerDown(node, event);
          }}
          onClick={() => {
            onSelect(node.id);
          }}
          style={{
            minWidth: 200,
            padding: size.space["3"],
            borderRadius: size.radius.md,
            border: `2px solid ${
              isDropTarget
                ? color["action.primary"]
                : inSubtreePreview
                  ? color["text.warning"]
                  : isSelected
                    ? color["action.primary"]
                    : color["border.default"]
            }`,
            background: inSubtreePreview
              ? color["surface.warningSubtle"]
              : isDropTarget
                ? color["surface.primarySubtle"]
                : color["surface.panel"],
            color: color["text.primary"],
            textAlign: "left",
            display: "grid",
            gap: size.space["1"],
            cursor: "grab",
          }}
        >
          <strong>{positionTitle(node)}</strong>
          <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
            {dept}
          </span>
          <span style={{ fontSize: typography.caption.size, color: color["text.secondary"] }}>
            {person}
          </span>
        </button>
        {reports.length > 0 && (
          <button
            type="button"
            aria-expanded={!isCollapsed}
            aria-label={`${isCollapsed ? "Expand" : "Collapse"} direct reports for ${positionTitle(node)}`}
            onClick={() => {
              onToggleCollapse(node.id);
            }}
            style={{
              paddingInline: size.space["2"],
              border: `1px solid ${color["border.default"]}`,
              background: color["surface.panel"],
              color: color["text.secondary"],
              fontSize: typography.caption.size,
            }}
          >
            {isCollapsed ? `Show ${String(reports.length)} reports` : "Direct reports"}
          </button>
        )}
      </div>
      {reports.length > 0 && !isCollapsed && (
        <div
          role="group"
          aria-label={`Direct reports of ${positionTitle(node)}`}
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "start",
            justifyContent: "center",
            gap: size.space["4"],
            paddingTop: size.space["2"],
            borderTop: `2px solid ${color["border.default"]}`,
          }}
        >
          {reports.map((child) => (
            <TreeNode
              key={child.id}
              scene={scene}
              node={child}
              selection={selection}
              collapsed={collapsed}
              previewSubtree={previewSubtree}
              dropTargetId={dropTargetId}
              onToggleCollapse={onToggleCollapse}
              onSelect={onSelect}
              onPointerDown={onPointerDown}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** [draft] Interactive reporting tree with per-user collapse and subtree drag preview. */
export function OrgChartSurface({ editor }: { readonly editor: Editor }): ReactNode {
  const scene = useScene(editor);
  const { selection } = useView(editor);
  const rootRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(() => new Set());
  const [problem, setProblem] = useState("");
  const gesture = useGesture<Id, { readonly sourceId: Id; readonly targetId: Id | null }>(editor, {
    threshold: 6,
    preview(sourceId, event) {
      const root = rootRef.current;
      return root ? { sourceId, targetId: targetPositionAt(root, event, sourceId) } : null;
    },
    commit(sourceId, event, live) {
      const root = rootRef.current;
      if (!root || !canEdit(editor, sourceId)) return;
      const targetId = targetPositionAt(root, event, sourceId);
      const current = live.nodes.find(({ id }) => id === sourceId);
      if (!current || !targetId || managerIdOf(current) === targetId) return;
      if (wouldCreateCycle(live, sourceId, targetId)) {
        setProblem("Reparent would create a cycle. Choose a manager outside this subtree.");
        return;
      }
      const result = editor.execute(REPARENT, reparentInput(sourceId, targetId), "host");
      setProblem(result.ok ? "" : result.problem.message);
      if (result.ok)
        void result.value.receipt?.settled.then((settled) => {
          if (!settled.ok) setProblem(settled.problem.message);
        });
    },
  });
  const dragState = gesture.preview;
  const roots = directReports(scene, null);
  const previewSubtree = dragState ? subtreeIds(scene, dragState.sourceId) : null;
  const toggleCollapse = (id: Id): void => {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const onPointerDown = (node: SceneNode, event: PointerEvent<HTMLButtonElement>): void => {
    if (canEdit(editor, node.id)) gesture.start(event, node.id);
  };
  const select = (id: Id): void => {
    editor.execute("core.select.set", { ids: [id] }, "host");
  };

  return (
    <section
      ref={rootRef}
      data-org-ui=""
      aria-label="Reporting structure"
      {...gesture.handlers}
      style={{
        display: "grid",
        gap: size.space["4"],
        padding: size.space["4"],
        justifyItems: "center",
      }}
    >
      <style>{controlsCss}</style>
      {dragState && previewSubtree && (
        <div
          role="status"
          data-org-preview-banner=""
          style={{
            padding: `${String(size.space["1"])}px ${String(size.space["3"])}px`,
            borderRadius: size.radius.pill,
            background: color["surface.warningSubtle"],
            color: color["text.primary"],
            fontSize: typography.caption.size,
          }}
        >
          Moving subtree ({previewSubtree.size} positions)
          {dragState.targetId ? ` under ${managerName(scene, dragState.targetId)}` : ""}
        </div>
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
      <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["5"] }}>
        {roots.map((rootNode) => (
          <TreeNode
            key={rootNode.id}
            scene={scene}
            node={rootNode}
            selection={selection}
            collapsed={collapsed}
            previewSubtree={previewSubtree}
            dropTargetId={dragState?.targetId ?? null}
            onToggleCollapse={toggleCollapse}
            onSelect={select}
            onPointerDown={onPointerDown}
          />
        ))}
      </div>
      {[
        { label: "Departments", records: departmentsOf(scene) },
        { label: "People", records: peopleOf(scene) },
      ].map(({ label, records }) =>
        records.length > 0 ? (
          <div key={label} role="group" aria-label={label}>
            <strong>{label}</strong>
            <div style={{ display: "flex", flexWrap: "wrap", gap: size.space["2"] }}>
              {records.map((record) => {
                const name = record.texts["name"]?.trim() ?? "";
                return (
                  <button
                    key={record.id}
                    type="button"
                    aria-pressed={selection.includes(record.id)}
                    onClick={() => {
                      select(record.id);
                    }}
                  >
                    {name === "" ? record.id : name}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null,
      )}
    </section>
  );
}
