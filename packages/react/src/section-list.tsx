import { searchTargetCenter, sectionGroups, sectionPosition, type Editor } from "@blanco/editor";
import type { Id, Scene, SceneEdge, SceneNode } from "@blanco/model";
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useBoardContext } from "./board-provider";
import { useSelection } from "./hooks";

export function useSectionScene(editor: Editor): Scene {
  return useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    () => editor.session.snapshot().scene,
  );
}

export function sectionName(node: SceneNode): string {
  const title = node.texts["title"]?.trim();
  return title?.length ? title : "Untitled section";
}

function rowLabel(editor: Editor, item: SceneNode | SceneEdge): string {
  if ("pose" in item) {
    if (item.type === "core.section" && item.v === 1) return `Section: ${sectionName(item)}`;
    const definition = editor.shape(item.type);
    if (definition?.v === item.v) return definition.accessibleName(item);
  } else if (item.type === "core.connector" && item.v === 1) {
    const label = item.texts["label"]?.trim();
    return label?.length ? `Connector: ${label}` : "Connector";
  }
  return `${item.type}: ${item.id}`;
}

export function SectionList({
  onFocusObject,
  className,
}: {
  readonly onFocusObject: (id: Id) => void;
  readonly className?: string | undefined;
}): ReactNode {
  const { editor } = useBoardContext();
  const scene = useSectionScene(editor);
  const selection = useSelection();
  const groups = useMemo(() => sectionGroups(scene), [scene]);
  const items = groups.flatMap(({ section, objects }) =>
    section ? [section, ...objects] : objects,
  );
  const [focusId, setFocusId] = useState<Id | null>(null);
  const active =
    items.find(({ id }) => id === focusId) ??
    items.find(({ id }) => selection.includes(id)) ??
    items[0];
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const row = (item: SceneNode | SceneEdge, isSection: boolean) => {
    const name = rowLabel(editor, item);
    const at =
      "pose" in item
        ? sectionPosition(scene, item)
        : searchTargetCenter(scene, item.id, (type) => editor.shape(type));
    const position = at
      ? `X ${String(Math.round(at.x))}, Y ${String(Math.round(at.y))}`
      : "Position unavailable";
    const action = isSection ? "Jump to section" : "Focus object";
    return (
      <button
        type="button"
        key={item.id}
        role="option"
        aria-selected={selection.includes(item.id)}
        aria-label={name}
        aria-description={`${position}. ${action}.`}
        tabIndex={item === active ? 0 : -1}
        ref={(element) => {
          if (element) refs.current.set(item.id, element);
          else refs.current.delete(item.id);
        }}
        onFocus={() => {
          setFocusId(item.id);
        }}
        onClick={() => {
          onFocusObject(item.id);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            event.stopPropagation();
            const index = items.indexOf(item) + (event.key === "ArrowDown" ? 1 : -1);
            const next = items[index];
            if (next) refs.current.get(next.id)?.focus();
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            onFocusObject(item.id);
          }
        }}
      >
        {name}
        <span aria-hidden="true" className="blanco-section-position">
          {position} · {action}
        </span>
      </button>
    );
  };

  return (
    <nav
      className={["blanco-section-list", className].filter(Boolean).join(" ")}
      aria-label="Objects"
    >
      {groups.length ? (
        <div role="listbox" aria-label="Object list">
          {groups.map(({ section, objects }) => {
            const name = section ? sectionName(section) : "Outside sections";
            return (
              <div key={section?.id ?? ""} role="group" aria-label={name}>
                <div className="blanco-section-group-name" aria-hidden="true">
                  {name}
                </div>
                {section && row(section, true)}
                {objects.map((item) => row(item, false))}
              </div>
            );
          })}
        </div>
      ) : (
        <p>No objects on this board.</p>
      )}
    </nav>
  );
}

export function ObjectList({ className }: { readonly className?: string }): ReactNode {
  const { editor } = useBoardContext();
  return (
    <SectionList
      className={className}
      onFocusObject={(id) => {
        if (!editor.execute("core.view.frame", { id }, "menu").ok) {
          editor.execute("core.select.set", { ids: [id] }, "menu");
        }
      }}
    />
  );
}
