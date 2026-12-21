import { selectedConnectors } from "./connector-style";
import { ConnectorStyleControls } from "./connector-style-controls";
import { groupAction } from "./group-action";
import { Link as LinkIcon, ExternalLink } from "lucide-react";
import { isLinkableType } from "@blanco/model";
import { linkDestination, nodeLink, openObjectLink } from "./object-links";
import { Tooltip } from "./ui/tooltip";
import { PaletteCommands } from "./command-palette";
import { unionBounds, type Bounds } from "@blanco/geometry";
import { createSceneIndex } from "@blanco/konva";
import type { Editor } from "@blanco/editor";
import type { Id, JsonValue, Op, SceneNode } from "@blanco/model";
import { breakpoint, color, shadow, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useRef,
  useMemo,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AlignLeft, Ellipsis, Lock, PanelRightOpen, Trash2, CaseSensitive } from "lucide-react";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { isTextInput } from "./board-shortcuts";
import { notifyAfterCommand, useNotify } from "./notify";
import { usePhoneLayout } from "./phone-layout";
import { useInspectorState } from "./inspector-state";
import { useSelectionPlacement, type Area } from "./floating-placement";
import { CONNECTOR } from "./connector-gesture";
import { ConnectTargetList, SelectedConnectorFocus } from "./connector-targets";
import { frameMove, frameTargets, MOVE_TO_FRAME } from "./frame-move";
import { revealWorkspace, sectionTitleRise } from "./workspace-camera";
import { sectionName } from "./section-list";
import { Button, Icon } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";
import {
  colorChoice,
  ColorPicker,
  closedShape,
  styleValue,
  type FillProperty,
} from "./color-picker";
import { Dialog, DialogTitle } from "./ui/dialog";

import { PoseEditor } from "./panels";
import { EDIT_TEXT_ID, editableNode } from "./canvas-editing";

const SHORTCUT = "Alt+Enter";

interface FillSpec {
  readonly node: SceneNode;
  readonly path: readonly string[];
  readonly kind: "sticky" | "shape";
  readonly current: JsonValue;
}

const ALIGN_MODES = [
  ["left", "Left"],
  ["center", "Center"],
  ["right", "Right"],
  ["top", "Top"],
  ["middle", "Middle"],
  ["bottom", "Bottom"],
] as const;

const DISTRIBUTE_MODES = [
  ["horizontal", "Distribute horizontally"],
  ["vertical", "Distribute vertically"],
] as const;

const selectionBarCss = `
.blanco-pose-dialog { --blanco-inspector-field-height:${String(size.space["6"])}px; position:absolute; z-index:10; top:50%; left:50%; transform:translate(-50%,-50%); width:min(calc(100% - ${String(size.space["5"])}px),${String(size["inspector.width"])}px); padding:${String(size.space["4"])}px; background:${color["surface.panel"]}; border-radius:${String(size.radius.xl)}px; box-shadow:${shadow.overlay}; }
/* Match the absolute stage inset so the initial anchor and measured placement share an origin. */
[data-blanco-selection-host] { position:absolute; inset:0; pointer-events:none; }
.blanco-selection-bar { pointer-events:auto; }
.blanco-selection-bar[hidden] { display:none; }
.blanco-selection-bar[data-blanco-sheet] { box-shadow:${shadow.overlay};}
.blanco-fill-dot {width:${String(size["icon.size"])}px;height:${String(size["icon.size"])}px; border:1px solid ${color["border.control"]}; border-radius:50%;}

.blanco-selection-bar {
  position: absolute;
  z-index: 4;
  display: flex;
  inline-size: max-content;
  max-inline-size: calc(100% - 24px);
  align-items: center;
  gap: ${String(size.space["1"])}px;
  box-sizing:border-box;
  height:${String(size["dock.height"])}px;
  padding: 0 ${String(size.space["1"])}px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
  color: ${color["text.primary"]};
  font: inherit;
}
[data-blanco-board] .blanco-selection-bar .blanco-ui-button.blanco-line-style { width:auto; padding-inline:${String(size.space["2"])}px; display:block;white-space:nowrap; }
.blanco-line-style small {display:block;color:${color["text.secondary"]};}
.blanco-selection-bar button { min-height: ${String(size["target.desktop"])}px; }
[data-blanco-board] .blanco-selection-bar .blanco-ui-button { padding:0; display:grid;place-items:center;width:${String(size["target.desktop"])}px; }
.blanco-selection-swatch {
  display: flex;
  align-items: center;
  gap: ${String(size.space["2"])}px;
  width: 100%;
  min-height: ${String(size["target.desktop"])}px;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.blanco-selection-swatch:is(:disabled, [aria-disabled="true"], [data-disabled]) {
  color: ${color["text.secondary"]};
  cursor: default;
}
.blanco-selection-mixed {
  margin: 0;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  color: ${color["text.secondary"]};
  font-size: ${String(typography.caption.size)}px;
}
@media (pointer: coarse), (width < ${String(breakpoint.desktop.min)}px) {
  .blanco-pose-dialog { --blanco-inspector-field-height:${String(size["target.min"])}px; }
  .blanco-selection-bar button,
  .blanco-selection-swatch {
    min-width: ${String(size["target.min"])}px;
    min-height: ${String(size["target.min"])}px;
  }
}
`;

function useView(editor: Editor) {
  return useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view(), [editor]),
    useCallback(() => editor.view(), [editor]),
  );
}

function useScene(editor: Editor) {
  return useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
}

function usePreview(editor: Editor) {
  return useSyncExternalStore(
    useCallback((listener) => editor.subscribePreview(listener), [editor]),
    useCallback(() => editor.preview(), [editor]),
    useCallback(() => editor.preview(), [editor]),
  );
}

function fillSpec(editor: Editor, node: SceneNode): FillSpec | undefined {
  const shape = editor.shape(node.type);
  if (!shape) return undefined;
  if (typeof node.props["color"] === "string" && shape.fieldAccess(["color"]) === "writable")
    return { node, path: ["color"], kind: "sticky", current: node.props["color"] };
  if ("fill" in node.props && shape.fieldAccess(["fill"]) === "writable")
    return { node, path: ["fill"], kind: "shape", current: node.props["fill"] ?? null };
  return undefined;
}

function menuItem(
  key: string,
  children: ReactNode,
  disabled: boolean,
  onSelect: () => void,
  reason?: string,
) {
  return (
    <MenuItem key={key} disabled={disabled} onSelect={onSelect}>
      <button
        type="button"
        aria-disabled={disabled || undefined}
        title={reason}
        className="blanco-selection-swatch"
      >
        {children}
      </button>
    </MenuItem>
  );
}

export function SelectionBar(): ReactNode {
  const { editor, role, onProblem, connector, placementColours, objectLinks } = useBoardContext();
  const notify = useNotify();
  const inspector = useInspectorState();
  const phone = usePhoneLayout();
  const view = useView(editor);
  const scene = useScene(editor);
  const preview = usePreview(editor);
  const [actionMenu, setActionMenu] = useState<"actions" | "frames" | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dialogRoot = useRef<HTMLElement | null>(null);
  const returnToStage = useRef(false);
  const focusStage = (): void => {
    (bar.current?.closest("[data-blanco-board]") ?? dialogRoot.current)
      ?.querySelector<HTMLElement>("[data-blanco-stage]")
      ?.focus({ preventScroll: true });
  };
  const closeMenuToStage = (event: Event): void => {
    if (!returnToStage.current) return;
    returnToStage.current = false;
    event.preventDefault();
    focusStage();
  };
  const [dismissedSheet, setDismissedSheet] = useState<readonly Id[]>();
  const [poseOpen, setPoseOpen] = useState(false);
  const [fillOpen, setFillOpen] = useState(false);
  const [sourceId, setSourceId] = useState<Id>();
  const [connection, setConnection] = useState<{ readonly id: Id; readonly name: string }>();
  const nodes = view.selection
    .map((id) => scene.nodes.find((node) => node.id === id))
    .filter((node): node is SceneNode => node !== undefined);
  const connectors = useMemo(
    () => selectedConnectors(scene.edges, view.selection),
    [scene.edges, view.selection],
  );
  const onlyConnectors = connectors.length > 0;
  const edge =
    onlyConnectors ||
    (view.selection.length === 1 && scene.edges.some(({ id }) => id === view.selection[0]));
  const ids = edge ? [...view.selection] : nodes.map((node) => node.id);
  const selectionKey = JSON.stringify(ids);
  useLayoutEffect(() => {
    setActionMenu(null);
  }, [selectionKey]);
  const hidden =
    phone ||
    (!nodes.length && !edge) ||
    view.focus !== null ||
    (preview !== null && !preview.connector);
  const connectSource =
    view.tool === CONNECTOR ? scene.nodes.find(({ id }) => id === sourceId) : undefined;
  useEffect(() => {
    if (sourceId === undefined || connectSource) return;
    setSourceId(undefined);
    if (view.tool === CONNECTOR) connector.close();
  }, [connector, connectSource, sourceId, view.tool]);
  const activeConnection =
    connection && view.selection.length === 1 && view.selection[0] === connection.id
      ? connection
      : undefined;

  useEffect(() => {
    if (hidden) return;
    dialogRoot.current = bar.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.defaultPrevented || event.key !== "Enter" || !event.altKey) return;
      if (event.target instanceof Element && isTextInput(event.target)) return;
      const board = bar.current?.closest("[data-blanco-board]");
      if (event.target instanceof Element && event.target.closest("[data-blanco-board]") !== board)
        return;
      setDismissedSheet(undefined);
      const first = bar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (bar.current?.hidden) {
        event.preventDefault();
        requestAnimationFrame(() => first?.focus());
        return;
      }
      if (!first) return;
      event.preventDefault();
      first.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [hidden]);

  const index = useMemo(() => {
    if (hidden) return null;
    const result = createSceneIndex((type) => editor.shape(type));
    result.update(scene);
    return result;
  }, [editor, scene, hidden]);
  const { zoom, offsetX, offsetY } = view.camera;
  const geometry = useMemo(() => {
    const selected = new Set(view.selection);
    const records = view.selection.flatMap((id) => index?.get(id) ?? []);
    const record = records[0];
    const freeEnd =
      record?.kind === "edge" && record.edge.b.kind === "point" && records.length === 1;
    const occupiedBounds = records.flatMap((item) => {
      if (item.kind !== "edge") return [item.worldBounds];
      const endpoints = [item.edge.a, item.edge.b].flatMap((end) =>
        end.kind === "bound" ? (index?.get(end.target)?.worldBounds ?? []) : [],
      );
      return [item.worldBounds, ...endpoints];
    });
    const bounds = freeEnd
      ? { minX: record.b.x, maxX: record.b.x, minY: record.b.y, maxY: record.b.y }
      : unionBounds(occupiedBounds);
    const screen = (b: Bounds): Area => ({
      x: b.minX * zoom + offsetX,
      y: b.minY * zoom + offsetY,
      width: (b.maxX - b.minX) * zoom,
      height: (b.maxY - b.minY) * zoom,
    });
    const anchor = bounds ? { ...screen(bounds) } : null;
    if (anchor) {
      const titleTop = records.reduce(
        (top, item) =>
          item.kind === "node" && item.node.type === "core.section"
            ? Math.min(top, screen(item.worldBounds).y - sectionTitleRise)
            : top,
        anchor.y,
      );
      anchor.height += anchor.y - titleTop;
      anchor.y = titleTop;
    }
    const obstacles: Area[] = records
      .filter((r) => r.kind === "edge")
      .map((r) => screen(r.worldBounds));
    if (index && bounds) {
      const margin = size["inspector.width"] / zoom;
      for (const item of index.query({
        minX: bounds.minX - margin,
        minY: bounds.minY - margin,
        maxX: bounds.maxX + margin,
        maxY: bounds.maxY + margin,
      })) {
        if (selected.has(item.id) || item.kind === "edge") continue;
        const other = index.get(item.id);
        if (
          other?.kind === "node" &&
          other.node.type !== "core.section" &&
          other.node.type !== "core.group"
        )
          obstacles.push(screen(item));
      }
    }
    return { anchor, obstacles, selected: occupiedBounds.map(screen) };
  }, [index, view.selection, zoom, offsetX, offsetY]);
  const bounds = geometry.anchor;
  const centre = { x: bounds ? bounds.x + bounds.width / 2 : 0 };
  const top = bounds?.y ?? 0,
    bottom = top + (bounds?.height ?? 0);
  const gap = size.space["2"];
  const placement = useSelectionPlacement(bar, !hidden, geometry.anchor, geometry.obstacles);

  const connectionFocus = activeConnection ? (
    <SelectedConnectorFocus
      editor={editor}
      key={activeConnection.id}
      name={activeConnection.name}
    />
  ) : null;
  if (hidden || !bounds) return connectionFocus;

  const flipped = top - gap - size["target.desktop"] < size["header.height"];
  const resolved = placement ?? {
    left: centre.x,
    top: flipped ? bottom + gap : top - gap - size["target.desktop"],
    flipped,
  };
  const style: CSSProperties = {
    zIndex: placement?.zIndex,
    left: resolved.left,
    top: resolved.top,
    transform: "translateX(-50%)",
  };

  const writable =
    canWriteWithRole(role, undefined) &&
    editor.session.status().kind !== "read-only" &&
    editor.session.status().kind !== "opening" &&
    editor.session.status().kind !== "closed";
  const grouping = actionMenu === "actions" ? groupAction(editor, writable) : undefined;
  const specs = nodes.map((node) => fillSpec(editor, node));
  const fillable =
    nodes.length > 0 &&
    writable &&
    specs.every((spec): spec is FillSpec => spec !== undefined) &&
    specs.every((spec) => spec.kind === specs[0]?.kind) &&
    specs.every(
      (spec) =>
        editor.availability("core.field.set", {
          target: "node",
          id: spec.node.id,
          path: [...spec.path],
          value: spec.current,
        }).available,
    );
  const current = (field: FillProperty) => {
    const values = nodes.map((node) => styleValue(node, field));
    return values.every((value) => value === values[0]) ? values[0] : undefined;
  };
  const pattern = specs.every((spec) => spec?.kind === "shape") && nodes.every(closedShape);
  const supportsCustom =
    pattern || nodes.every((node) => node.type === "core.sticky" && node.v === 1);
  const colourField = specs[0]?.kind === "sticky" ? "color" : "fill";

  const colour = current(colourField);
  const applyFill = (field: FillProperty, value: JsonValue): void => {
    const ops: Op[] = nodes.map((node) => ({
      op: "field.set",
      target: "node",
      id: node.id,
      path: [field],
      value,
    }));
    const result = editor.session.submit(ops, { description: "Change fill" });
    if (!result.ok) {
      onProblem?.(result.problem);
      return;
    }
    if (field === "color" || field === "fill")
      placementColours.set(field === "color" ? "sticky" : "shape", value);
    void result.value.settled.then((settled) => {
      if (!settled.ok) onProblem?.(settled.problem);
    });
  };

  const allLocked = nodes.every((node) => node.locked);
  const duplicate = editor.availability("core.node.duplicate", { ids });
  const remove = editor.availability("core.node.delete", { ids });
  const lock = editor.availability("core.lock.set", { ids, locked: !allLocked });
  const connect = editor.availability("core.tool.set", { tool: CONNECTOR });
  const target = nodes.length === 1 && view.selection.length === 1 ? nodes[0] : undefined;
  const link = target && nodeLink(target);
  const destination =
    link &&
    linkDestination(
      editor,
      link,
      link.kind === "node" ? scene.nodes.find((n) => n.id === link.id) : undefined,
    );
  const connectAvailable =
    target &&
    editor
      .shape(target.type)
      ?.geometry.ports(target)
      .some(({ accepts }) => accepts !== "in");
  const sections = target ? frameTargets(scene.nodes, target) : [];
  const announce = (message: string, result: ReturnType<Editor["execute"]>): void => {
    if (result.ok) void notifyAfterCommand(editor, notify, result.value, message);
  };
  const openConnect = () => {
    if (!target) return;
    dialogRoot.current = bar.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
    if (
      connector.from(target, {
        confirmed(outcome, from, to) {
          setSourceId(undefined);
          const id = editor.view().selection[0];
          if (id) {
            setConnection({ id, name: `Connector from ${from} to ${to}` });
          }
          void notifyAfterCommand(editor, notify, outcome, `${from} connects to ${to}`);
        },
        problem(problem) {
          onProblem?.(problem);
        },
      })
    )
      setSourceId(target.id);
  };
  const openPose = (): void => {
    dialogRoot.current = bar.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
    setPoseOpen(true);
  };
  const objects = (count: number): string =>
    `${String(count)} ${count === 1 ? "object" : "objects"}`;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!(event.target instanceof HTMLElement)) return;
    if (
      !event.currentTarget.contains(event.target) ||
      event.target.hasAttribute("data-blanco-confirmed-connector")
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (placement?.sheet) setDismissedSheet(view.selection);
      bar.current
        ?.closest("[data-blanco-board]")
        ?.querySelector<HTMLElement>("[data-blanco-stage]")
        ?.focus({ preventScroll: true });
      return;
    }
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
    ];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    const next = forward
      ? (index + 1) % buttons.length
      : (index - 1 + buttons.length) % buttons.length;
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  };

  return (
    <div
      ref={bar}
      className="blanco-selection-bar"
      data-blanco-sheet={placement?.sheet ? "" : undefined}
      role={placement?.sheet ? "dialog" : "toolbar"}
      hidden={placement?.sheet && dismissedSheet === view.selection}
      aria-label="Selection style"
      aria-keyshortcuts={SHORTCUT}
      data-blanco-selection-bar=""
      data-flipped={resolved.flipped ? "" : undefined}
      style={style}
      onKeyDownCapture={onKeyDown}
    >
      <style aria-hidden="true">{selectionBarCss}</style>
      <PaletteCommands
        entries={[
          {
            id: "move-to-frame",
            label: "Move to frame…",
            available:
              !!target &&
              writable &&
              sections.some(
                (section) => frameMove(editor, target.id, section.id).availability.available,
              ),
            run: () => {
              setActionMenu("frames");
            },
          },
          {
            id: "fill",
            label: "Fill",
            available: fillable,
            run: () => {
              setFillOpen(true);
            },
          },
          {
            id: "position-size",
            label: "Position and size…",
            available: !!target && writable && !!editableNode(scene.nodes, target.id),
            run: openPose,
          },
          {
            id: "connect-to",
            label: "Connect to…",
            available: writable && connect.available && !!connectAvailable,
            run: openConnect,
          },
          ...(inspector
            ? [
                {
                  id: "details",
                  label: "Details",
                  available: true,
                  run: () => {
                    inspector.show();
                  },
                },
              ]
            : []),
        ]}
      />
      {connectionFocus}
      {nodes.length > 0 && allLocked && (
        <Button
          variant="ghost"
          data-blanco-lock-indicator=""
          aria-label="Unlock"
          title="Unlock"
          aria-disabled={!lock.available || undefined}
          onClick={() => {
            if (!lock.available) return;
            returnToStage.current = true;
            announce(
              `Unlocked ${objects(ids.length)}`,
              editor.execute("core.lock.set", { ids, locked: false }, "menu"),
            );
          }}
        >
          <Icon icon={Lock} />
        </Button>
      )}
      {fillable && (
        <Menu
          label="Fill"
          open={fillOpen}
          onOpenChange={setFillOpen}
          placement="header"
          selectionBounds={geometry.selected}
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="Fill" title="Fill">
              <span
                aria-hidden="true"
                className="blanco-fill-dot"
                style={{
                  background: colorChoice(typeof colour === "string" ? colour : null).sample,
                }}
              />
            </Button>
          }
        >
          <ColorPicker
            menu
            kind={colourField === "color" ? "sticky" : "shape"}
            current={current(colourField)}
            pattern={current("fillPattern")}
            opacity={current("fillOpacity")}
            supportsPattern={pattern}
            supportsCustom={supportsCustom}
            apply={(field, value) => {
              returnToStage.current = true;
              applyFill(field, value);
            }}
            closeCustom={() => {
              returnToStage.current = false;
              setFillOpen(false);
              bar.current?.querySelector<HTMLElement>('button[aria-label="Fill"]')?.focus();
            }}
          />
        </Menu>
      )}
      {target && Object.keys(target.texts).length > 0 && (
        <Button
          variant="ghost"
          aria-label="Edit selected text"
          title="Edit text"
          disabled={!writable || !editableNode(scene.nodes, target.id)}
          onClick={() => editor.execute(EDIT_TEXT_ID, target.id, "toolbar")}
        >
          <Icon icon={CaseSensitive} />
        </Button>
      )}
      {nodes.length >= 2 && (
        <Menu
          label="Align"
          placement="header"
          selectionBounds={geometry.selected}
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="Align" title="Align">
              <Icon icon={AlignLeft} />
            </Button>
          }
        >
          {ALIGN_MODES.map(([mode, label]) => {
            const available = editor.availability("core.arrange.align", { ids, mode });
            return menuItem(
              `align-${mode}`,
              label,
              !available.available,
              () => {
                returnToStage.current = true;
                editor.execute("core.arrange.align", { ids, mode }, "menu");
              },
              available.available ? undefined : available.reason,
            );
          })}
          {DISTRIBUTE_MODES.map(([mode, label]) => {
            const available = editor.availability("core.arrange.distribute", { ids, mode });
            return menuItem(
              `distribute-${mode}`,
              label,
              !available.available,
              () => {
                returnToStage.current = true;
                editor.execute("core.arrange.distribute", { ids, mode }, "menu");
              },
              available.available ? undefined : available.reason,
            );
          })}
        </Menu>
      )}
      <Dialog
        container={dialogRoot}
        open={connectSource !== undefined}
        modal={false}
        onOpenChange={(open) => {
          if (!open) {
            setSourceId(undefined);
            connector.close();
          }
        }}
        onOpenAutoFocus={(event) => {
          const first = dialogRoot.current?.querySelector<HTMLElement>(
            "[data-blanco-connect-target]",
          );
          if (first) {
            event.preventDefault();
            first.focus();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (
            editor
              .view()
              .selection.some((id) =>
                editor.session.snapshot().scene.edges.some((edge) => edge.id === id),
              )
          )
            return;
          bar.current
            ?.querySelector<HTMLElement>('button[aria-label="Selection actions"]')
            ?.focus();
        }}
      >
        <section
          style={{
            position: "absolute",
            zIndex: 10,
            left: Math.max(size.space["4"], centre.x - 120),
            top: size["header.height"] + gap,
            width: 240,
            maxWidth: "90%",
            maxHeight: "45%",
            overflowY: "auto",
            padding: size.space["4"],
            background: color["surface.panel"],
            borderRadius: size.radius.lg,
            boxShadow: shadow.overlay,
          }}
        >
          <DialogTitle>
            <h2 style={{ marginTop: 0, fontSize: typography.heading.size }}>Connect to…</h2>
          </DialogTitle>
          <p>Choose a name or click an object on the board.</p>
          {connectSource && (
            <ConnectTargetList
              editor={editor}
              scene={scene}
              source={connectSource}
              choose={(node) => {
                connector.choose(node);
              }}
            />
          )}
          <footer
            style={{
              display: "flex",
              justifyContent: "flex-end",
              marginBlockStart: size.space["3"],
            }}
          >
            <Button
              variant="secondary"
              onClick={() => {
                setSourceId(undefined);
                connector.close();
              }}
            >
              Cancel
            </Button>
          </footer>
        </section>
      </Dialog>
      {nodes.length > 0 && (
        <Menu
          label={actionMenu === "frames" ? "Move to frame" : "Selection actions"}
          open={actionMenu !== null}
          onOpenChange={(open) => {
            setActionMenu(open ? "actions" : null);
          }}
          placement="header"
          selectionBounds={geometry.selected}
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="Selection actions" title="Selection actions">
              <Icon icon={Ellipsis} />
            </Button>
          }
        >
          {actionMenu !== "frames" &&
            menuItem(
              "duplicate",
              "Duplicate",
              !duplicate.available,
              () => {
                returnToStage.current = true;
                const result = editor.execute("core.node.duplicate", { ids }, "menu");
                announce(
                  result.ok ? `Duplicated ${objects(result.value.affected.length)}` : "",
                  result,
                );
              },
              duplicate.available ? undefined : duplicate.reason,
            )}
          {grouping &&
            menuItem(grouping.id, grouping.label, false, () => {
              returnToStage.current = true;
              const result = editor.execute(grouping.id, grouping.input, "menu");
              if (!result.ok) onProblem?.(result.problem);
            })}
          {target && sections.length > 0 && actionMenu === "actions" && (
            <MenuItem
              onSelect={(e) => {
                e.preventDefault();
                setActionMenu("frames");
              }}
            >
              <button type="button" className="blanco-selection-swatch">
                Move to frame…
              </button>
            </MenuItem>
          )}
          {actionMenu === "frames" &&
            target &&
            sections.map((section) => {
              const { input, availability: available } = frameMove(editor, target.id, section.id);
              return menuItem(
                `frame-${section.id}`,
                <>
                  {sectionName(section)}
                  {!available.available && (
                    <span className="blanco-menu-reason">{available.reason}</span>
                  )}
                </>,
                !available.available,
                () => {
                  returnToStage.current = true;
                  const result = editor.execute(MOVE_TO_FRAME, input, "menu");
                  announce(`Moved to ${sectionName(section)}`, result);
                  if (result.ok) {
                    const board = bar.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
                    requestAnimationFrame(() => {
                      revealWorkspace(editor, board, input.id);
                    });
                  }
                },
                available.available ? undefined : available.reason,
              );
            })}
          {actionMenu !== "frames" && (
            <>
              {menuItem(
                "connect",
                "Connect to…",
                !writable || !connect.available || !connectAvailable,
                openConnect,
                !writable
                  ? "Session is read-only"
                  : !connect.available
                    ? connect.reason
                    : connectAvailable
                      ? undefined
                      : "Choose one object with a port",
              )}
              {(["forward", "backward"] as const).map((direction) => {
                const label = direction === "forward" ? "Bring forward" : "Send backward";
                const available = editor.availability("core.arrange.order", { ids, direction });
                return menuItem(
                  direction,
                  label,
                  !writable || !available.available,
                  () => {
                    returnToStage.current = true;
                    editor.execute("core.arrange.order", { ids, direction }, "menu");
                  },
                  available.available ? undefined : available.reason,
                );
              })}
              {target &&
                menuItem(
                  "pose",
                  "Position and size…",
                  !writable || !editableNode(scene.nodes, target.id),
                  openPose,
                )}
              {menuItem(
                "lock",
                allLocked ? "Unlock" : "Lock",
                !lock.available,
                () => {
                  returnToStage.current = true;
                  announce(
                    `${allLocked ? "Unlocked" : "Locked"} ${objects(ids.length)}`,
                    editor.execute("core.lock.set", { ids, locked: !allLocked }, "menu"),
                  );
                },
                lock.available ? undefined : lock.reason,
              )}
              {menuItem(
                "delete",
                "Delete",
                !remove.available,
                () => {
                  returnToStage.current = true;
                  const outcome = editor.execute("core.node.delete", { ids }, "menu");
                  announce(`Deleted ${objects(ids.length)}`, outcome);
                  // Deletion removes this menu and its trigger in the same render.
                  if (outcome.ok) requestAnimationFrame(focusStage);
                },
                remove.available ? undefined : remove.reason,
              )}
            </>
          )}
        </Menu>
      )}
      {target && (
        <Dialog
          open={poseOpen}
          container={dialogRoot}
          onOpenChange={setPoseOpen}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            bar.current
              ?.querySelector<HTMLElement>('button[aria-label="Selection actions"]')
              ?.focus();
          }}
        >
          <section className="blanco-pose-dialog">
            <DialogTitle>
              <h2>Position and size</h2>
            </DialogTitle>
            <PoseEditor
              key={target.id}
              editor={editor}
              node={target}
              writable={writable && !!editableNode(scene.nodes, target.id)}
              compact
              onApplied={() => {
                setPoseOpen(false);
              }}
            />
            <Button
              variant="ghost"
              onClick={() => {
                setPoseOpen(false);
              }}
            >
              Close
            </Button>
          </section>
        </Dialog>
      )}
      {onlyConnectors && writable && (
        <ConnectorStyleControls edges={connectors} selectionBounds={geometry.selected} />
      )}
      {inspector && (
        <Button variant="ghost" aria-label="Details" onClick={inspector.show}>
          <Icon icon={PanelRightOpen} />
        </Button>
      )}
      {edge && (
        <Button
          variant="ghost"
          aria-label="Delete"
          disabled={!writable || !remove.available}
          title={remove.available ? "Delete connector" : remove.reason}
          onClick={() => {
            announce(
              ids.length === 1 ? "Deleted connector" : `Deleted ${String(ids.length)} connectors`,
              editor.execute("core.node.delete", { ids }, "menu"),
            );
          }}
        >
          <Icon icon={Trash2} />
        </Button>
      )}
      {target?.v === 1 && isLinkableType(target.type) && writable && (
        <Button
          variant="ghost"
          aria-label="Link…"
          title={destination ?? "Link…"}
          disabled={!editableNode(scene.nodes, target.id)}
          onClick={() => {
            objectLinks.edit(target.id);
          }}
        >
          <Icon icon={LinkIcon} />
        </Button>
      )}
      {target && link && (
        <Tooltip label={destination ?? "Open link"}>
          <Button
            variant="ghost"
            aria-label="Open link"
            title={destination}
            onClick={(e) => {
              openObjectLink(editor, target.id, e.currentTarget, notify);
            }}
          >
            <Icon icon={ExternalLink} />
          </Button>
        </Tooltip>
      )}
    </div>
  );
}
