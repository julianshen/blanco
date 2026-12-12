import { shapeIcons } from "./shape-icons";
import { Input } from "./ui/fields";
import { objectTypeLabel } from "./object-type-label";
import {
  searchScene,
  searchTargetCenter,
  sectionGroups,
  sectionPosition,
  type Editor,
} from "@blanco/editor";
import {
  sectionDisplayTitle,
  type Id,
  type Scene,
  type SceneEdge,
  type SceneNode,
} from "@blanco/model";
import {
  ArrowUpRight,
  Cable,
  ChevronDown,
  Frame,
  Pencil,
  Shapes,
  StickyNote,
  Type,
  CornerUpRight,
} from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentPropsWithRef,
  type ReactNode,
  type RefObject,
} from "react";
import { useBoardContext } from "./board-provider";
import { frameMove, frameTargets, MOVE_TO_FRAME } from "./frame-move";
import { revealWorkspace } from "./workspace-camera";
import { useSelection } from "./hooks";
import { Tooltip, TooltipProvider } from "./ui/tooltip";
import { Button, Icon } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";

export function useSectionScene(editor: Editor): Scene {
  return useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    () => editor.session.snapshot().scene,
  );
}

export function sectionName(node: SceneNode): string {
  return sectionDisplayTitle(node.texts["title"]);
}

function endpointLabel(
  editor: Editor,
  nodes: readonly SceneNode[],
  endpoint: SceneEdge["a"],
): string {
  if (endpoint.kind !== "bound") return "Free point";
  const node = nodes.find((n) => n.id === endpoint.target);
  if (!node) return "Object";
  const text = (["title", "label", "body", "alt"] as const)
    .map((key) => node.texts[key]?.trim())
    .find((value) => Boolean(value));
  if (text) return text;
  return editor.shape(node.type)?.accessibleName(node) ?? "Object";
}

function rowLabel(
  editor: Editor,
  nodes: readonly SceneNode[],
  item: SceneNode | SceneEdge,
): string {
  if ("pose" in item) {
    if (item.type === "core.section" && item.v === 1) return `Section: ${sectionName(item)}`;
    const definition = editor.shape(item.type);
    if (definition?.v === item.v) return definition.accessibleName(item);
  } else if (item.type === "core.connector" && item.v === 1) {
    const label = item.texts["label"]?.trim();
    if (item.a.kind === "bound" || item.b.kind === "bound") {
      const endpoints = `${endpointLabel(editor, nodes, item.a)} → ${endpointLabel(editor, nodes, item.b)}`;
      return label?.length ? `${label} (${endpoints})` : endpoints;
    }
    return label?.length ? `Connector: ${label}` : "Connector";
  }
  return `${item.type}: ${item.id}`;
}

const typeIcons = {
  "core.sticky": StickyNote,
  "core.section": Frame,
  "core.text": Type,
  "core.connector": Cable,
  ...shapeIcons,
  "core.freehand": Pencil,
} as const;

interface OutlineSearch {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly query: string;
  readonly setQuery: (query: string) => void;
}

function OutlineMoveButton(props: ComponentPropsWithRef<"button">): ReactNode {
  return (
    <Tooltip label="Move to frame">
      <button {...props} type="button" className="blanco-outline-move">
        <Icon icon={CornerUpRight} />
        <span>Move to frame</span>
      </button>
    </Tooltip>
  );
}

function OutlineMove({
  subject,
  label,
  tabIndex,
  frames,
  move,
}: {
  readonly subject: SceneNode;
  readonly label: string;
  readonly tabIndex: number;
  readonly frames: readonly SceneNode[];
  readonly move: (subject: Id, parent: Id) => void;
}): ReactNode {
  return (
    <Menu
      within=".blanco-board-outline"
      placement="header"
      label="Move to frame"
      trigger={<OutlineMoveButton aria-label={`Move ${label} to frame`} tabIndex={tabIndex} />}
    >
      <FrameMenuItems subject={subject} frames={frames} move={move} />
    </Menu>
  );
}

function FrameMenuItems({
  subject,
  frames,
  move,
}: {
  readonly subject: SceneNode;
  readonly frames: readonly SceneNode[];
  readonly move: (subject: Id, parent: Id) => void;
}): ReactNode {
  const { editor } = useBoardContext();
  return frameTargets(frames, subject).map((target) => {
    const { availability } = frameMove(editor, subject.id, target.id);
    const available = availability.available;
    return (
      <MenuItem
        key={target.id}
        disabled={!available}
        onSelect={() => {
          move(subject.id, target.id);
        }}
      >
        <Button
          variant="ghost"
          aria-disabled={!available || undefined}
          title={available ? undefined : availability.reason}
        >
          {sectionName(target)}
          {!available && (
            <span className="blanco-menu-reason" aria-hidden="true">
              {availability.reason}
            </span>
          )}
        </Button>
      </MenuItem>
    );
  });
}

export function SectionList({
  onFocusObject,
  className,
  outline,
}: {
  readonly onFocusObject: (id: Id) => void;
  readonly className?: string | undefined;
  readonly outline?: OutlineSearch;
}): ReactNode {
  const { editor, role } = useBoardContext();
  const scene = useSectionScene(editor);
  const selection = useSelection();
  const isOutline = outline !== undefined;
  const [collapsed, setCollapsed] = useState<ReadonlySet<Id>>(() => new Set());
  const [problem, setProblem] = useState("");
  const groups = useMemo(() => {
    const groups = sectionGroups(scene);
    const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
    const frameIds = new Set(groups.flatMap(({ section }) => (section ? [section.id] : [])));
    const containingFrame = (node: SceneNode) => {
      const seen = new Set([node.id]);
      let parent = node.parentId;
      while (parent !== null && !seen.has(parent)) {
        if (frameIds.has(parent)) return nodes.get(parent);
        seen.add(parent);
        parent = nodes.get(parent)?.parentId ?? null;
      }
      return undefined;
    };
    const positionOf = (item: SceneNode | SceneEdge) =>
      "pose" in item
        ? sectionPosition(scene, item)
        : searchTargetCenter(scene, item.id, (type) => editor.shape(type));
    return groups.map(({ section, objects }) => {
      const entries = objects.map((item) => ({ item, at: positionOf(item) }));
      if (isOutline)
        entries.sort(
          (a, b) =>
            (a.at?.y ?? Infinity) - (b.at?.y ?? Infinity) ||
            (a.at?.x ?? Infinity) - (b.at?.x ?? Infinity),
        );
      return {
        section,
        parentFrame: isOutline && section ? containingFrame(section) : undefined,
        entries: section ? [{ item: section, at: positionOf(section) }, ...entries] : entries,
      };
    });
  }, [editor, isOutline, scene]);
  const query = outline?.query.trim() ?? "";
  const matches = useMemo(
    () =>
      query
        ? new Set(searchScene(scene, query, (type) => editor.shape(type)).map(({ id }) => id))
        : null,
    [editor, query, scene],
  );
  const shown = matches
    ? groups
        .map((group) => ({
          ...group,
          entries: group.entries.filter(({ item }) => matches.has(item.id)),
        }))
        .filter(({ entries }) => entries.length > 0)
    : groups.map((group) =>
        isOutline && group.section && collapsed.has(group.section.id)
          ? { ...group, entries: group.entries.filter(({ item }) => item.id === group.section?.id) }
          : group,
      );
  const items = shown.flatMap(({ entries }) => entries.map(({ item }) => item));
  const [focusId, setFocusId] = useState<Id | null>(null);
  const active =
    items.find(({ id }) => id === focusId) ??
    items.find(({ id }) => selection.includes(id)) ??
    items[0];
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const pendingFocus = useRef<Id | null>(null);
  const searchInput = outline?.input;

  useLayoutEffect(() => {
    if (!pendingFocus.current) return;
    const target = refs.current.get(pendingFocus.current) ?? searchInput?.current;
    pendingFocus.current = null;
    target?.focus();
  }, [scene, searchInput]);

  const move = (id: Id, parent: Id) => {
    setProblem("");
    pendingFocus.current = id;
    const result = editor.execute(MOVE_TO_FRAME, { id, parent }, "menu");
    if (!result.ok) {
      pendingFocus.current = null;
      setProblem(result.problem.message);
    } else {
      const element = refs.current.get(id) ?? searchInput?.current ?? null;
      requestAnimationFrame(() => {
        revealWorkspace(editor, element, id);
      });
      void result.value.receipt?.settled.then((settled) => {
        if (!settled.ok) setProblem(settled.problem.message);
      });
    }
  };

  const frames = isOutline ? groups.flatMap(({ section }) => (section ? [section] : [])) : [];
  const writable = role === "owner" || role === "editor";
  return (
    <TooltipProvider>
      {outline && (
        <label className="blanco-outline-search">
          <span className="blanco-outline-search-label">Search outline</span>
          <Input
            ref={outline.input}
            type="search"
            value={outline.query}
            placeholder="Search outline"
            onChange={(event) => {
              outline.setQuery(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              const first = items[0];
              if (!first) return;
              if (event.key === "ArrowDown") {
                event.preventDefault();
                refs.current.get(first.id)?.focus();
              } else if (event.key === "Enter" && query) {
                event.preventDefault();
                onFocusObject(first.id);
              }
            }}
          />
        </label>
      )}
      {problem && (
        <p role="alert" className="blanco-outline-problem">
          {problem}
        </p>
      )}
      <nav
        className={["blanco-section-list", className].filter(Boolean).join(" ")}
        aria-label="Objects"
      >
        {shown.length ? (
          <div
            role={isOutline ? undefined : "listbox"}
            aria-label={isOutline ? undefined : "Object list"}
          >
            {shown.map(({ section, parentFrame, entries }) => {
              const name = section ? sectionName(section) : "Outside sections";
              const caption =
                !isOutline || !section || !entries.some(({ item }) => item.id === section.id);
              return (
                <div
                  key={section?.id ?? ""}
                  role="group"
                  aria-label={name}
                  data-section={!!section}
                >
                  {caption && (
                    <div className="blanco-section-group-name" aria-hidden="true">
                      {name}
                    </div>
                  )}
                  {entries.map(({ item, at }) => {
                    const label = rowLabel(editor, scene.nodes, item);
                    const jump = item === section;
                    const position = at
                      ? `X ${String(Math.round(at.x))}, Y ${String(Math.round(at.y))}`
                      : "Position unavailable";
                    const action = jump ? "Jump to section" : "Focus object";
                    const selected = selection.includes(item.id);
                    const frame = jump ? parentFrame : section;
                    const membership = frame ? `Frame: ${sectionName(frame)}` : "No frame";
                    const description = isOutline
                      ? `${objectTypeLabel(item.type)}. ${membership}. ${position}. ${action}.`
                      : `${position}. ${action}.`;
                    const TypeIcon =
                      Object.entries(typeIcons).find(([type]) => type === item.type)?.[1] ?? Shapes;
                    const primary = (
                      <button
                        type="button"
                        key={item.id}
                        role={isOutline ? undefined : "option"}
                        aria-selected={isOutline ? undefined : selected}
                        aria-pressed={isOutline ? selected : undefined}
                        aria-label={label}
                        aria-description={description}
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
                            const index =
                              items.indexOf(item) + (event.key === "ArrowDown" ? 1 : -1);
                            const next = items[index];
                            if (next) refs.current.get(next.id)?.focus();
                          } else if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            event.stopPropagation();
                            onFocusObject(item.id);
                          }
                        }}
                      >
                        {isOutline && (
                          <TypeIcon className="blanco-outline-type" aria-hidden="true" />
                        )}
                        <span className="blanco-outline-name">{label}</span>
                        {isOutline && (
                          <ArrowUpRight className="blanco-outline-jump" aria-hidden="true" />
                        )}
                        <span aria-hidden="true" className="blanco-section-position">
                          {isOutline ? objectTypeLabel(item.type) : `${position} · ${action}`}
                        </span>
                      </button>
                    );
                    if (!isOutline) return primary;
                    const canMove =
                      writable &&
                      "pose" in item &&
                      frames.some(({ id }) => id !== item.id && id !== item.parentId);
                    return (
                      <div key={item.id} data-blanco-outline-row="" data-frame={jump || undefined}>
                        {primary}
                        {jump && !query && (
                          <Button
                            variant="ghost"
                            aria-label={`${collapsed.has(item.id) ? "Expand" : "Collapse"} ${name}`}
                            aria-expanded={!collapsed.has(item.id)}
                            onClick={() => {
                              setCollapsed((previous) => {
                                const next = new Set(previous);
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                return next;
                              });
                            }}
                          >
                            <Icon icon={ChevronDown} />
                          </Button>
                        )}
                        {canMove && (
                          <OutlineMove
                            subject={item}
                            label={label}
                            frames={frames}
                            tabIndex={item === active ? 0 : -1}
                            move={move}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <p>{query ? "No matching objects." : "No objects on this board."}</p>
        )}
      </nav>
    </TooltipProvider>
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
