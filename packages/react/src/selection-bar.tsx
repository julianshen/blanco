import {
  applyTransform,
  pointsBounds,
  poseCorners,
  unionBounds,
  worldToScreen,
  worldTransformOf,
  type Bounds,
} from "@blanco/geometry";
import type { Editor } from "@blanco/editor";
import type { Id, JsonValue, Op, Pose, Scene, SceneNode } from "@blanco/model";
import { color, shadow, size, type as typography } from "@blanco/theme";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AlignLeft, Check, Ellipsis, PaintBucket } from "lucide-react";
import { canWriteWithRole, useBoardContext } from "./board-provider";
import { isTextInput } from "./board-shortcuts";
import { usePhoneLayout } from "./phone-layout";
import { Button, Icon } from "./ui/button";
import { Menu, MenuItem } from "./ui/menu";

const SHORTCUT = "Alt+Enter";

interface FillSwatch {
  readonly label: string;
  readonly value: JsonValue;
  readonly token: keyof typeof color;
}

const STICKY_SWATCHES: readonly FillSwatch[] = [
  { label: "Yellow", value: "yellow", token: "sticky.yellow" },
  { label: "Purple", value: "purple", token: "sticky.purple" },
  { label: "Green", value: "green", token: "sticky.green" },
];

const SHAPE_SWATCHES: readonly FillSwatch[] = [
  { label: "Yellow", value: "sticky.yellow", token: "sticky.yellow" },
  { label: "Purple", value: "sticky.purple", token: "sticky.purple" },
  { label: "Green", value: "sticky.green", token: "sticky.green" },
  { label: "Accent purple", value: "accent.purple", token: "accent.purple" },
  { label: "Accent blue", value: "accent.blue", token: "accent.blue" },
  { label: "Accent green", value: "accent.green", token: "accent.green" },
];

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
.blanco-selection-swatch[aria-checked="true"] { font-weight: 600; }
.blanco-selection-swatch-dot {
  width: ${String(size.space["4"])}px;
  height: ${String(size.space["4"])}px;
  flex: none;
  border: 1px solid ${color["border.strong"]};
  border-radius: ${String(size.radius.pill)}px;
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

function sectionName(editor: Editor, node: SceneNode): string {
  const text = Object.values(node.texts)
    .map((value) => value.trim())
    .find((value) => value.length > 0);
  return text ?? editor.shape(node.type)?.accessibleName(node) ?? "Section";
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
  const { editor, role, onProblem } = useBoardContext();
  const phone = usePhoneLayout();
  const view = useView(editor);
  const scene = useScene(editor);
  const preview = usePreview(editor);
  const bar = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<{ readonly top: number; readonly flipped: boolean }>();
  const nodes = view.selection
    .map((id) => scene.nodes.find((node) => node.id === id))
    .filter((node): node is SceneNode => node !== undefined);
  const hidden = phone || nodes.length === 0 || view.focus !== null || preview !== null;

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

  const bounds = worldBounds(editor, scene, nodes);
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
  const flipped = top < size["header.height"] + size.space["6"];
  const baseTop = flipped ? bottom + gap : top - gap;

  useLayoutEffect(() => {
    const element = bar.current;
    const board = element?.closest("[data-blanco-board]");
    const stage = board?.querySelector<HTMLElement>("[data-blanco-stage]");
    if (!element || !board || !stage) return;
    const stageRect = stage.getBoundingClientRect();
    const barHeight =
      element.getBoundingClientRect().height || size["target.desktop"] + 2 * size.space["1"];
    const headerBottoms = [".blanco-header-identity", ".blanco-header-actions"]
      .map((selector) => board.querySelector<HTMLElement>(selector))
      .filter((header): header is HTMLElement => header !== null)
      .map((header) => header.getBoundingClientRect().bottom - stageRect.top);
    const topSafe = Math.max(size["header.height"], ...headerBottoms) + gap;
    const dock = board.querySelector<HTMLElement>(".blanco-dock");
    const dockTop = dock ? dock.getBoundingClientRect().top - stageRect.top : Infinity;
    const bottomSafe = Number.isFinite(dockTop) ? dockTop - gap : stageRect.height - gap;
    let nextTop = baseTop;
    if (nextTop + barHeight > bottomSafe) nextTop = bottomSafe - barHeight;
    if (nextTop < topSafe) nextTop = topSafe;
    setPlacement((previous) =>
      previous?.top === nextTop && previous.flipped === flipped
        ? previous
        : { top: nextTop, flipped },
    );
  }, [baseTop, flipped, gap]);

  if (hidden || !bounds) return null;

  const resolved = placement ?? { top: baseTop, flipped };
  const style: CSSProperties = {
    left: centre.x,
    top: resolved.top,
    transform: `translate(-50%, ${resolved.flipped ? "0" : "-100%"})`,
  };

  const writable =
    canWriteWithRole(role, undefined) &&
    editor.session.status().kind !== "read-only" &&
    editor.session.status().kind !== "opening" &&
    editor.session.status().kind !== "closed";
  const specs = nodes.map((node) => fillSpec(editor, node));
  const fillable =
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
  const swatches = fillable && specs[0]?.kind === "sticky" ? STICKY_SWATCHES : SHAPE_SWATCHES;
  const current = specs.map((spec) => spec?.current);
  const mixed = new Set(current.map((value) => JSON.stringify(value))).size > 1;
  const currentSwatch = mixed
    ? undefined
    : swatches.find((swatch) => JSON.stringify(swatch.value) === JSON.stringify(current[0]));

  const applyFill = (value: JsonValue): void => {
    const ops: Op[] = specs.flatMap((spec) =>
      spec === undefined
        ? []
        : [
            {
              op: "field.set" as const,
              target: "node" as const,
              id: spec.node.id,
              path: spec.path,
              value,
            },
          ],
    );
    const result = editor.session.submit(ops, { description: "Change fill" });
    if (!result.ok) {
      onProblem?.(result.problem);
      return;
    }
    void result.value.settled.then((settled) => {
      if (!settled.ok) onProblem?.(settled.problem);
    });
  };

  const ids = nodes.map((node) => node.id);
  const sections = scene.nodes.filter((node) => node.type === "core.section");
  const allLocked = nodes.every((node) => node.locked);
  const duplicate = editor.availability("core.node.duplicate", { ids });
  const remove = editor.availability("core.node.delete", { ids });
  const lock = editor.availability("core.lock.set", { ids, locked: !allLocked });
  const connect = editor.availability("core.tool.set", { tool: "blanco.chrome.connector" });
  const target = nodes.length === 1 ? nodes[0] : undefined;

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
      <style>{selectionBarCss}</style>
      {fillable && (
        <Menu
          label="Fill"
          placement="header"
          trigger={
            <Button variant="ghost" aria-label="Fill" title="Fill">
              <Icon icon={PaintBucket} />
              Fill
            </Button>
          }
        >
          {mixed ? (
            <p className="blanco-selection-mixed">Mixed</p>
          ) : (
            <p className="blanco-selection-mixed">{currentSwatch?.label ?? "None"}</p>
          )}
          {swatches.map((swatch) => {
            const checked = !mixed && JSON.stringify(swatch.value) === JSON.stringify(current[0]);
            return (
              <MenuItem
                key={swatch.label}
                onSelect={() => {
                  applyFill(swatch.value);
                }}
              >
                <button type="button" aria-checked={checked} className="blanco-selection-swatch">
                  <span
                    aria-hidden="true"
                    className="blanco-selection-swatch-dot"
                    style={{ background: color[swatch.token] }}
                  />
                  {swatch.label}
                  {checked && <Icon icon={Check} />}
                </button>
              </MenuItem>
            );
          })}
        </Menu>
      )}
      {nodes.length >= 2 && (
        <Menu
          label="Align"
          placement="header"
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
                editor.execute("core.arrange.distribute", { ids, mode }, "menu");
              },
              available.available ? undefined : available.reason,
            );
          })}
        </Menu>
      )}
      <Menu
        label="More"
        placement="header"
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
            editor.execute("core.node.duplicate", { ids }, "menu");
          },
          duplicate.available ? undefined : duplicate.reason,
        )}
        {target && sections.length > 0 && <p className="blanco-selection-mixed">Move to frame</p>}
        {target &&
          sections.map((section) => {
            const available = editor.availability("core.node.reparent", {
              id: target.id,
              parent: section.id,
              neighbours: { after: null, before: null },
            });
            return menuItem(
              `frame-${section.id}`,
              sectionName(editor, section),
              !available.available,
              () => {
                editor.execute(
                  "core.node.reparent",
                  {
                    id: target.id,
                    parent: section.id,
                    neighbours: { after: null, before: null },
                  },
                  "menu",
                );
              },
              available.available ? undefined : available.reason,
            );
          })}
        {menuItem(
          "connect",
          "Connect to…",
          !writable || !connect.available,
          () => {
            editor.execute("core.tool.set", { tool: "blanco.chrome.connector" }, "menu");
          },
          !writable ? "Session is read-only" : connect.available ? undefined : connect.reason,
        )}
        {menuItem(
          "lock",
          allLocked ? "Unlock" : "Lock",
          !lock.available,
          () => {
            editor.execute("core.lock.set", { ids, locked: !allLocked }, "menu");
          },
          lock.available ? undefined : lock.reason,
        )}
        {menuItem(
          "delete",
          "Delete",
          !remove.available,
          () => {
            editor.execute("core.node.delete", { ids }, "menu");
          },
          remove.available ? undefined : remove.reason,
        )}
      </Menu>
    </div>
  );
}
