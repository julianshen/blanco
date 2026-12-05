import {
  applyTransform,
  pointsBounds,
  poseCorners,
  unionBounds,
  worldToScreen,
  worldTransformOf,
  type Bounds,
} from "@blanco/geometry";
import { searchTargetCenter, type Editor } from "@blanco/editor";
import type { Id, JsonValue, Op, Pose, Scene, SceneNode } from "@blanco/model";
import { color, shadow, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AlignLeft, Ellipsis, Lock, PaintBucket } from "lucide-react";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { isTextInput } from "./board-shortcuts";
import { notifyAfterCommand, useNotify } from "./notify";
import { usePhoneLayout } from "./phone-layout";
import { useInspectorState } from "./inspector-state";
import { useSelectionPlacement } from "./floating-placement";
import { CONNECTOR } from "./connector-gesture";
import { ConnectTargetList, SelectedConnectorFocus } from "./connector-targets";
import { frameMove, frameTargets, MOVE_TO_FRAME } from "./frame-move";
import { sectionName } from "./section-list";
import { Button, Icon } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";
import {
  ColorPicker,
  CustomColorForm,
  closedShape,
  styleValue,
  type FillProperty,
} from "./color-picker";
import { Dialog, DialogTitle } from "./ui/dialog";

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
.blanco-selection-bar {
  position: absolute;
  z-index: 4;
  display: flex;
  inline-size: max-content;
  max-inline-size: calc(100% - 24px);
  align-items: center;
  gap: ${String(size.space["1"])}px;
  padding: ${String(size.space["1"])}px;
  border: 1px solid ${color["border.subtle"]};
  border-radius: ${String(size.radius.lg)}px;
  background: ${color["surface.panel"]};
  box-shadow: ${shadow.float};
  color: ${color["text.primary"]};
  font: inherit;
}
.blanco-selection-bar button { min-height: ${String(size["target.desktop"])}px; }
.blanco-selection-bar .blanco-ui-button { padding-inline: ${String(size.space["2"])}px; }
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
.blanco-selection-mixed {
  margin: 0;
  padding: ${String(size.space["1"])}px ${String(size.space["2"])}px;
  color: ${color["text.secondary"]};
  font-size: ${String(typography.caption.size)}px;
}
@media (pointer: coarse) {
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

function worldBounds(editor: Editor, scene: Scene, nodes: readonly SceneNode[]): Bounds | null {
  const byId = new Map(scene.nodes.map((node) => [node.id, node]));
  const boxes: Bounds[] = [];
  for (const node of nodes) {
    const chain: Pose[] = [];
    const seen = new Set<Id>();
    let current: SceneNode | undefined = node;
    while (current) {
      if (seen.has(current.id)) break;
      seen.add(current.id);
      chain.unshift(current.pose);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    const shape = editor.shape(node.type);
    const local =
      shape?.v === node.v
        ? shape.geometry.bounds(node)
        : { x: 0, y: 0, w: node.pose.w, h: node.pose.h, r: 0 };
    const transform = worldTransformOf(chain);
    const box = pointsBounds(poseCorners(local).map((point) => applyTransform(transform, point)));
    if (box) boxes.push(box);
  }
  return unionBounds(boxes);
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
      <button type="button" disabled={disabled} title={reason} className="blanco-selection-swatch">
        {children}
      </button>
    </MenuItem>
  );
}

export function SelectionBar(): ReactNode {
  const { editor, role, onProblem, connector } = useBoardContext();
  const notify = useNotify();
  const inspector = useInspectorState();
  const phone = usePhoneLayout();
  const view = useView(editor);
  const scene = useScene(editor);
  const preview = usePreview(editor);
  const bar = useRef<HTMLDivElement>(null);
  const dialogRoot = useRef<HTMLElement | null>(null);
  const returnToStage = useRef(false);
  const focusStage = (): void => {
    bar.current
      ?.closest("[data-blanco-board]")
      ?.querySelector<HTMLElement>("[data-blanco-stage]")
      ?.focus({ preventScroll: true });
  };
  const closeMenuToStage = (event: Event): void => {
    if (!returnToStage.current) return;
    returnToStage.current = false;
    event.preventDefault();
    focusStage();
  };
  const [customOpen, setCustomOpen] = useState(false);
  const [sourceId, setSourceId] = useState<Id>();
  const [connection, setConnection] = useState<{ readonly id: Id; readonly name: string }>();
  const nodes = view.selection
    .map((id) => scene.nodes.find((node) => node.id === id))
    .filter((node): node is SceneNode => node !== undefined);
  const edge =
    view.selection.length === 1 && scene.edges.some(({ id }) => id === view.selection[0]);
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
    connection && view.selection.includes(connection.id) ? connection : undefined;

  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.defaultPrevented || event.key !== "Enter" || !event.altKey) return;
      if (event.target instanceof Element && isTextInput(event.target)) return;
      const first = bar.current?.querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (!first) return;
      event.preventDefault();
      first.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [hidden]);

  const link = edge
    ? searchTargetCenter(scene, view.selection[0] ?? "", (type) => editor.shape(type))
    : null;
  const bounds =
    worldBounds(editor, scene, nodes) ??
    (link ? { minX: link.x, maxX: link.x, minY: link.y, maxY: link.y } : null);
  const camera = view.camera;
  const centre = bounds
    ? worldToScreen(camera, {
        x: (bounds.minX + bounds.maxX) / 2,
        y: (bounds.minY + bounds.maxY) / 2,
      })
    : { x: 0, y: 0 };
  const top = bounds ? bounds.minY * camera.zoom + camera.offsetY : 0;
  const bottom = bounds ? bounds.maxY * camera.zoom + camera.offsetY : 0;
  const gap = size.space["2"];
  const placement = useSelectionPlacement(bar, !hidden && bounds !== null, centre.x, top, bottom);

  const connectionFocus = activeConnection ? (
    <SelectedConnectorFocus key={activeConnection.id} name={activeConnection.name} />
  ) : null;
  if (hidden || !bounds) return connectionFocus;

  const flipped = top - gap - size["target.desktop"] < size["header.height"];
  const resolved = placement ?? {
    left: centre.x,
    top: flipped ? bottom + gap : top - gap - size["target.desktop"],
    flipped,
  };
  const style: CSSProperties = {
    left: resolved.left,
    top: resolved.top,
    transform: "translateX(-50%)",
  };

  const writable =
    canWriteWithRole(role, undefined) &&
    editor.session.status().kind !== "read-only" &&
    editor.session.status().kind !== "opening" &&
    editor.session.status().kind !== "closed";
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
    void result.value.settled.then((settled) => {
      if (!settled.ok) onProblem?.(settled.problem);
    });
  };

  const ids = edge ? [...view.selection] : nodes.map((node) => node.id);
  const allLocked = nodes.every((node) => node.locked);
  const duplicate = editor.availability("core.node.duplicate", { ids });
  const remove = editor.availability("core.node.delete", { ids });
  const lock = editor.availability("core.lock.set", { ids, locked: !allLocked });
  const connect = editor.availability("core.tool.set", { tool: CONNECTOR });
  const target = nodes.length === 1 ? nodes[0] : undefined;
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
  const objects = (count: number): string =>
    `${String(count)} ${count === 1 ? "object" : "objects"}`;

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!(event.target instanceof HTMLElement)) return;
    if (!event.currentTarget.contains(event.target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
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
      role="toolbar"
      aria-label="Selection style"
      aria-keyshortcuts={SHORTCUT}
      data-blanco-selection-bar=""
      data-flipped={resolved.flipped ? "" : undefined}
      style={style}
      onKeyDownCapture={onKeyDown}
    >
      <style aria-hidden="true">{selectionBarCss}</style>
      {connectionFocus}
      {nodes.length > 0 && allLocked && (
        <span
          data-blanco-lock-indicator=""
          role="img"
          aria-label="Locked"
          title="Locked"
          style={{
            display: "inline-flex",
            alignItems: "center",
            paddingInline: size.space["2"],
            color: color["text.secondary"],
          }}
        >
          <Icon icon={Lock} />
        </span>
      )}
      {fillable && (
        <Menu
          label="Fill"
          placement="header"
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="Fill" title="Fill">
              <Icon icon={PaintBucket} />
              Fill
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
            openCustom={() => {
              dialogRoot.current = bar.current?.closest<HTMLElement>("[data-blanco-board]") ?? null;
              setCustomOpen(true);
            }}
          />
        </Menu>
      )}
      {fillable && (
        <Dialog
          container={dialogRoot}
          open={customOpen}
          onOpenChange={setCustomOpen}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            bar.current?.querySelector<HTMLElement>('button[aria-label="Fill"]')?.focus();
          }}
        >
          <section
            style={{
              position: "absolute",
              zIndex: 10,
              left: centre.x,
              top: resolved.top + gap,
              transform: "translateX(-50%)",
              width: 280,
              maxWidth: "90%",
              padding: size.space["4"],
              background: color["surface.panel"],
              borderRadius: size.radius.lg,
              boxShadow: shadow.overlay,
            }}
          >
            <DialogTitle>
              <h2 style={{ marginTop: 0, fontSize: typography.heading.size }}>Custom colour</h2>
            </DialogTitle>
            <CustomColorForm
              initial={current(colourField)}
              apply={(value) => {
                applyFill(colourField, value);
              }}
              close={() => {
                setCustomOpen(false);
              }}
            />
          </section>
        </Dialog>
      )}
      {nodes.length >= 2 && (
        <Menu
          label="Align"
          placement="header"
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="Align" title="Align">
              <Icon icon={AlignLeft} />
              Align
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
          bar.current?.querySelector<HTMLElement>('button[aria-label="More"]')?.focus();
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
          <Button
            variant="ghost"
            onClick={() => {
              setSourceId(undefined);
              connector.close();
            }}
          >
            Cancel
          </Button>
        </section>
      </Dialog>
      {nodes.length > 0 && (
        <Menu
          label="More"
          placement="header"
          onCloseAutoFocus={closeMenuToStage}
          trigger={
            <Button variant="ghost" aria-label="More" title="More">
              <Icon icon={Ellipsis} />
              More
            </Button>
          }
        >
          {menuItem(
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
          {target && sections.length > 0 && <p className="blanco-selection-mixed">Move to frame</p>}
          {target &&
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
                  announce(
                    `Moved to ${sectionName(section)}`,
                    editor.execute(MOVE_TO_FRAME, input, "menu"),
                  );
                },
                available.available ? undefined : available.reason,
              );
            })}
          {menuItem(
            "connect",
            "Connect to…",
            !writable || !connect.available || !connectAvailable,
            () => {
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
            },
            !writable
              ? "Session is read-only"
              : !connect.available
                ? connect.reason
                : connectAvailable
                  ? undefined
                  : "Choose one object with a port",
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
              announce(
                `Deleted ${objects(ids.length)}`,
                editor.execute("core.node.delete", { ids }, "menu"),
              );
            },
            remove.available ? undefined : remove.reason,
          )}
        </Menu>
      )}
      {edge && (
        <Button
          variant="ghost"
          aria-label="Delete"
          disabled={!writable || !remove.available}
          title={remove.available ? "Delete connector" : remove.reason}
          onClick={() => {
            announce("Deleted connector", editor.execute("core.node.delete", { ids }, "menu"));
          }}
        >
          Delete
        </Button>
      )}
      {inspector && (
        <Button variant="ghost" aria-label="Details" onClick={inspector.show}>
          Details
        </Button>
      )}
    </div>
  );
}
