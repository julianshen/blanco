import { selectedConnectors } from "./connector-style";
import { ConnectorStyleControls } from "./connector-style-controls";
import { isLinkableType } from "@blanco/model";
import { nodeLink, openObjectLink } from "./object-links";
import { shapes } from "./shape-choices";
import { lineChoices } from "./line-choices";
import { linePresets } from "./connector-gesture";
import { shapeIcons } from "./shape-icons";
import { PlacementChips } from "./color-picker";
import { PaletteCommands, PaletteContext } from "./command-palette";
import { flushSync } from "react-dom";
import { nudgeStep } from "@blanco/geometry";
import { Input } from "./ui/fields";
import { fitWorkspace, revealWorkspace } from "./workspace-camera";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BoxSelect,
  ChevronLeft,
  CornerUpLeft,
  Ellipsis,
  Frame,
  Hand,
  Image as ImageIcon,
  List,
  Maximize,
  MessageCircle,
  MousePointer2,
  Eraser,
  Highlighter,
  PenLine,
  Puzzle,
  Redo2,
  Search,
  Shapes,
  Spline,
  StickyNote,
  Type as TypeIcon,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button, Icon, type Glyph } from "./ui/button";
import { Dialog, DialogTitle } from "./ui/dialog";
import { PoseEditor } from "./panels";
import type { Availability, Editor } from "@blanco/editor";
import { canvasMetrics, type Id, type JsonValue, type Scene, type SceneNode } from "@blanco/model";
import { size } from "@blanco/theme";
import {
  useContext,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { useAvailabilitySnapshot } from "./availability";
import { useBoardContext } from "./board-provider";
import { ColorPicker, colorChoice } from "./color-picker";
import { MarkerOptions, PenPresets, PenWidthControl } from "./pen-panel";
import { BOARD_SHORTCUT_IDS, historyFeedback, zoomInFactor } from "./chrome-actions";
import type { PhoneInteraction, PhoneMenu } from "./phone-interaction";
import { ConnectTargetList, SelectedConnectorFocus } from "./connector-targets";
import {
  phoneKeyboardVisible,
  usePhoneLayout,
  usePhoneDialogLayout,
  useVisualArea,
} from "./phone-layout";
import { PhoneSheet } from "./phone-sheet";
import { useSections } from "./board-sections";
import { PhoneGridView } from "./board-grid";
import { useSearchState } from "./board-search";
import { sectionName } from "./section-list";
import { frameMove, frameTargets, MOVE_TO_FRAME } from "./frame-move";
import { editableNode } from "./canvas-editing";
import { notifyAfterCommand, useNotify } from "./notify";

function objectCount(count: number): string {
  return `${String(count)} ${count === 1 ? "object" : "objects"}`;
}

export interface PhoneToolbarProps {
  readonly className?: string;
  readonly insertActions?: ReactNode;
  readonly moreActions?: ReactNode;
  readonly phoneComment?: { readonly active: boolean; readonly onClick: () => void } | undefined;
  readonly phonePluginTools?: readonly { readonly tool: string; readonly label: string }[];
  /** Use a host's object selection and omit actions that require a canvas. */
  readonly followSelection?: boolean;
}

function reasonFor(availability: Availability | undefined): string | undefined {
  if (!availability) return "Checking availability";
  return availability.available ? undefined : availability.reason;
}

function selectedNodes(scene: Scene, selection: readonly Id[]): Id[] {
  return selection.filter((id) => scene.nodes.some((node) => node.id === id));
}

function readPhoneAvailability(editor: Editor) {
  const ids = selectedNodes(editor.session.snapshot().scene, editor.view().selection);
  return {
    sticky: editor.availability("core.node.create", { type: "core.sticky" }),
    duplicate: editor.availability("core.node.duplicate", { ids }),
    delete: editor.availability("core.node.delete", { ids }),
    move: editor.availability("core.node.move", {
      ids,
      delta: { x: nudgeStep(editor.view().grid), y: 0 },
    }),
    align: editor.availability("core.arrange.align", { ids, mode: "left" }),
    group: editor.availability("core.group.create", { ids }),
  };
}

const historyActions = [
  { id: BOARD_SHORTCUT_IDS.undo, action: "undo", label: "Undo", icon: Undo2 },
  { id: BOARD_SHORTCUT_IDS.redo, action: "redo", label: "Redo", icon: Redo2 },
] as const;

function readHistoryAvailability(editor: Editor) {
  return {
    undo: editor.availability("core.history.undo", {}),
    redo: editor.availability("core.history.redo", {}),
  };
}

type PhoneAvailability = ReturnType<typeof readPhoneAvailability>;
type MoreAvailability = Partial<ReturnType<typeof readHistoryAvailability>> & {
  fit: Availability | undefined;
};

function PhoneActionButton({
  reason,
  visibleReason,
  variant,
  title,
  children,
  ...props
}: {
  readonly reason?: string | undefined;
  /** Show the reason as visible text inside the control, not only for assistive tech. [M3] */
  readonly visibleReason?: boolean | undefined;
  readonly variant?: "secondary" | "danger" | undefined;
  readonly title?: string | undefined;
  readonly children: ReactNode;
} & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "disabled" | "title" | "aria-describedby"
>): ReactNode {
  const reasonId = useId();
  return (
    <>
      <Button
        {...props}
        {...(variant ? { variant } : {})}
        type="button"
        disabled={reason !== undefined}
        title={reason ?? title}
        aria-describedby={reason !== undefined ? reasonId : undefined}
      >
        {children}
        {reason !== undefined && visibleReason && (
          <span className="blanco-phone-reason" id={reasonId}>
            {reason}
          </span>
        )}
      </Button>
      {reason !== undefined && !visibleReason && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
    </>
  );
}

function PhoneToolButton({
  icon,
  label,
  reason,
  active,
  className,
  onClick,
}: {
  readonly icon: Glyph;
  readonly label: string;
  readonly reason?: string | undefined;
  readonly active?: boolean;
  readonly className?: string;
  readonly onClick: () => void;
}): ReactNode {
  const reasonId = useId();
  const button = (
    <button
      type="button"
      className={["blanco-phone-tool", className].filter(Boolean).join(" ")}
      aria-label={label}
      aria-disabled={reason === undefined ? undefined : true}
      aria-pressed={active}
      aria-describedby={reason === undefined ? undefined : reasonId}
      title={reason}
      onClick={() => {
        if (reason === undefined) onClick();
      }}
    >
      <Icon icon={icon} />
      <span className="blanco-phone-tool-label">{label}</span>
      {active && (
        <span className="blanco-phone-tool-indicator" aria-hidden="true">
          ✓
        </span>
      )}
    </button>
  );
  if (reason === undefined) return button;
  return (
    <div className="blanco-phone-described-tool">
      {button}
      <span className="blanco-phone-tool-reason" id={reasonId}>
        {reason}
      </span>
    </div>
  );
}

const PLACE_HINTS: Readonly<Record<string, string>> = {
  "core.sticky": "Tap to place a sticky",
  "core.text": "Tap to place text",
  "core.rect": "Tap to place a rectangle",
  "core.ellipse": "Tap to place an ellipse",
  "core.diamond": "Tap to place a diamond",
  "core.triangle": "Tap to place a triangle",
  "core.star": "Tap to place a star",
  "core.callout": "Tap to place a callout",
  "core.blockArrow": "Tap to place a block arrow",
  "core.section": "Tap to place a section",
};
const titles: Readonly<Record<PhoneMenu, string>> = {
  more: "More tools",
  selection: "Selection actions",
  frames: "Move to frame",
  arrange: "Arrange",
  move: "Move by",
  ports: "Choose port",
  "connect-targets": "Connect to…",
};

function MoveBy({
  ids,
  reason,
  move,
  close,
}: {
  readonly ids: readonly Id[];
  readonly reason: string | undefined;
  readonly move: (ids: readonly Id[], x: number, y: number) => boolean;
  readonly close: () => void;
}): ReactNode {
  const { editor } = useBoardContext();
  const distance = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    () => nudgeStep(editor.view().grid),
  );
  const [selection] = useState(ids);
  const [dx, setDx] = useState("0");
  const [dy, setDy] = useState("0");
  const x = Number(dx);
  const y = Number(dy);
  const stale = ids.length !== selection.length || ids.some((id, index) => id !== selection[index]);
  const valid = dx.trim() !== "" && dy.trim() !== "" && Number.isFinite(x) && Number.isFinite(y);
  const blocked = reason ?? (stale ? "Selection changed. Open Move by again." : undefined);
  return (
    <form
      className="blanco-phone-menu"
      data-blanco-pending-text={dx !== "0" || dy !== "0"}
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked && valid && (x !== 0 || y !== 0) && move(selection, x, y)) close();
      }}
    >
      <fieldset className="blanco-phone-nudges" disabled={blocked !== undefined}>
        <legend>
          Nudge by {distance}
          {distance === 1 ? "" : " (grid)"}
        </legend>
        {(
          [
            ["left", ArrowLeft, -1, 0],
            ["right", ArrowRight, 1, 0],
            ["up", ArrowUp, 0, -1],
            ["down", ArrowDown, 0, 1],
          ] as const
        ).map(([direction, icon, stepX, stepY]) => (
          <Button
            key={direction}
            aria-label={`Nudge ${direction} by ${String(distance)}`}
            onClick={() => move(selection, stepX * distance, stepY * distance)}
          >
            <Icon icon={icon} />
          </Button>
        ))}
      </fieldset>
      <div className="blanco-phone-offsets">
        <label>
          <span>X offset</span>
          <Input
            type="number"
            step="any"
            value={dx}
            onChange={(event) => {
              setDx(event.currentTarget.value);
            }}
          />
        </label>
        <label>
          <span>Y offset</span>
          <Input
            type="number"
            step="any"
            value={dy}
            onChange={(event) => {
              setDy(event.currentTarget.value);
            }}
          />
        </label>
      </div>
      {blocked && <p role="status">{blocked}</p>}
      <button type="submit" disabled={blocked !== undefined || !valid || (x === 0 && y === 0)}>
        Apply
      </button>
    </form>
  );
}

function PhoneMenuSheet({
  container,
  menu,
  editor,
  phone,
  ids,
  writeReason,
  availability,
  moreAvailability,
  canvasTools,
  run,
  focusBoard,
  insertActions,
  moreActions,
  selected,
  pluginTools,
  onOpenSize,
}: {
  readonly container: RefObject<HTMLDivElement | null>;
  readonly menu: PhoneMenu;
  readonly editor: Editor;
  readonly phone: PhoneInteraction;
  readonly ids: Id[];
  readonly writeReason: string | undefined;
  readonly availability: PhoneAvailability | undefined;
  readonly moreAvailability: MoreAvailability;
  readonly canvasTools: boolean;
  readonly run: (id: string, input: JsonValue, message?: string) => boolean;
  readonly focusBoard: () => void;
  readonly insertActions: ReactNode;
  readonly moreActions: ReactNode;
  readonly selected: SceneNode | undefined;
  readonly pluginTools: NonNullable<PhoneToolbarProps["phonePluginTools"]>;
  readonly onOpenSize: () => void;
}): ReactNode {
  const openPalette = useContext(PaletteContext);
  const search = useSearchState();
  const zoom = useSyncExternalStore(
    (listener) => editor.subscribeView(listener),
    () => editor.view().camera.zoom,
  );
  const sections = useSections();
  const { objectLinks } = useBoardContext();
  const notify = useNotify();
  const mode = phone.read().mode;
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const escaped = useRef(false);
  const changeMode = (mode: "connect" | "pan" | "pen") => {
    phone.mode(mode);
    focusBoard();
  };
  const finish = (id: string, input: JsonValue, message?: string) => {
    if (!run(id, input, message)) return;
    phone.update({ menu: null });
    if (id === MOVE_TO_FRAME && selected) {
      const target = selected.id;
      requestAnimationFrame(() => {
        revealWorkspace(editor, container.current, target);
      });
    }
    focusBoard();
  };
  let entries: ReactNode;
  switch (menu) {
    case "more": {
      const history = (
        <div className="blanco-phone-tool-grid" role="group" aria-label="History">
          {historyActions.map(({ id, action, label, icon }) => (
            <PhoneToolButton
              key={id}
              icon={icon}
              label={label}
              reason={reasonFor(moreAvailability[action])}
              onClick={() => {
                if (run(id, {})) phone.update({ menu: null });
              }}
            />
          ))}
        </div>
      );
      entries = (
        <>
          {(canvasTools || insertActions) && (
            <section className="blanco-phone-menu-group blanco-phone-create" aria-label="Create">
              <h3>Create</h3>
              <div className="blanco-phone-tool-grid">
                {canvasTools && (
                  <>
                    <PhoneToolButton
                      icon={TypeIcon}
                      label="Text"
                      reason={writeReason}
                      onClick={() => {
                        phone.armPlace("core.text");
                        focusBoard();
                      }}
                    />
                    {writeReason ? (
                      <PhoneToolButton
                        icon={Shapes}
                        label="Shape"
                        reason={writeReason}
                        onClick={() => undefined}
                      />
                    ) : (
                      <details className="blanco-phone-shapes">
                        <summary className="blanco-phone-tool">
                          <Icon icon={Shapes} />
                          <span className="blanco-phone-tool-label">Shape</span>
                        </summary>
                        <div className="blanco-phone-tool-grid">
                          {shapes.map(([type, label]) => (
                            <PhoneToolButton
                              key={label}
                              icon={shapeIcons[type]}
                              label={label}
                              onClick={() => {
                                phone.armPlace(type);
                                focusBoard();
                              }}
                            />
                          ))}
                          {linePresets.map((preset) => (
                            <PhoneToolButton
                              key={preset}
                              icon={lineChoices[preset].icon}
                              label={lineChoices[preset].label}
                              active={phone.read().linePreset === preset}
                              onClick={() => {
                                phone.armLine(preset);
                                focusBoard();
                              }}
                            />
                          ))}
                        </div>
                      </details>
                    )}
                    <PhoneToolButton
                      icon={Spline}
                      label="Connector"
                      reason={writeReason}
                      active={mode === "connect"}
                      onClick={() => {
                        changeMode("connect");
                      }}
                    />
                    <PhoneToolButton
                      icon={PenLine}
                      label="Pen"
                      reason={writeReason}
                      active={mode === "pen"}
                      onClick={() => {
                        changeMode("pen");
                      }}
                    />
                    <PhoneToolButton
                      icon={Eraser}
                      label="Eraser"
                      reason={writeReason}
                      onClick={() => {
                        phone.activatePlugin(BOARD_SHORTCUT_IDS.eraser, "Eraser");
                        focusBoard();
                      }}
                    />
                    <PhoneToolButton
                      icon={Highlighter}
                      label="Highlighter"
                      reason={writeReason}
                      onClick={() => {
                        phone.activatePlugin(BOARD_SHORTCUT_IDS.highlighter, "Highlighter");
                        focusBoard();
                      }}
                    />
                    <PhoneToolButton
                      icon={Hand}
                      label="Hand"
                      active={mode === "pan"}
                      onClick={() => {
                        changeMode("pan");
                      }}
                    />
                    <PhoneToolButton
                      icon={Frame}
                      label="Section"
                      reason={writeReason}
                      onClick={() => {
                        phone.armPlace("core.section");
                        focusBoard();
                      }}
                    />
                  </>
                )}
                {!writeReason && insertActions && (
                  <div className="blanco-phone-insert-action">
                    <Icon icon={ImageIcon} />
                    {insertActions}
                  </div>
                )}
                {!writeReason &&
                  pluginTools.map(({ tool, label }) => (
                    <PhoneToolButton
                      key={tool}
                      icon={Puzzle}
                      label={label}
                      reason={reasonFor(editor.availability("core.tool.set", { tool }))}
                      onClick={() => {
                        phone.activatePlugin(tool, label);
                        focusBoard();
                      }}
                    />
                  ))}
              </div>
            </section>
          )}
          {canvasTools ? <PhoneGridView>{history}</PhoneGridView> : history}
          <section className="blanco-phone-tool-grid" aria-label="Navigation">
            {canvasTools && (
              <PhoneToolButton
                icon={BoxSelect}
                label="Select multiple"
                onClick={() => {
                  phone.mode("multiple");
                  focusBoard();
                }}
              />
            )}
            {openPalette && (
              <PhoneToolButton
                icon={List}
                label="Command palette…"
                onClick={() => {
                  phone.update({ menu: null });
                  openPalette();
                }}
              />
            )}
            <PhoneToolButton
              icon={Search}
              label="Search"
              onClick={() => {
                phone.update({ menu: null });
                search.open();
              }}
            />
            <PhoneToolButton
              icon={List}
              label="Object list"
              onClick={() => {
                phone.update({ menu: null });
                sections.openObjectList();
              }}
            />
          </section>
          {canvasTools && (
            <section className="blanco-phone-tool-grid" aria-label="Camera">
              <PhoneToolButton
                icon={Maximize}
                label="Fit board"
                reason={reasonFor(moreAvailability.fit)}
                onClick={() => {
                  // Measure the usable canvas after the More sheet stops occupying it.
                  flushSync(() => {
                    phone.update({ menu: null });
                  });
                  run("core.view.fit", { target: "board" });
                }}
              />
              <PhoneToolButton
                icon={ZoomIn}
                label="Zoom in"
                reason={zoom >= canvasMetrics.zoomMax ? "At maximum zoom" : undefined}
                onClick={() => {
                  run("core.view.zoom", { factor: zoomInFactor });
                }}
              />
              <PhoneToolButton
                icon={ZoomOut}
                label="Zoom out"
                reason={zoom <= canvasMetrics.zoomMin ? "At minimum zoom" : undefined}
                onClick={() => {
                  run("core.view.zoom", { factor: 1 / zoomInFactor });
                }}
              />
              {(
                [
                  ["Pan left", ArrowLeft, size["target.min"], 0],
                  ["Pan right", ArrowRight, -size["target.min"], 0],
                  ["Pan up", ArrowUp, 0, size["target.min"]],
                  ["Pan down", ArrowDown, 0, -size["target.min"]],
                ] as const
              ).map(([label, icon, dx, dy]) => (
                <PhoneToolButton
                  key={label}
                  icon={icon}
                  label={label}
                  onClick={() => {
                    run("core.view.pan", { dx, dy });
                  }}
                />
              ))}
            </section>
          )}
          {editor.view().groupPath.length > 0 && (
            <section className="blanco-phone-tool-grid" aria-label="Group">
              <PhoneToolButton
                icon={CornerUpLeft}
                label="Exit group"
                onClick={() => {
                  run("core.group.exit", {});
                  phone.update({ menu: null });
                }}
              />
            </section>
          )}
          {moreActions}
        </>
      );
      break;
    }
    case "selection":
      entries = selected && (
        <>
          {nodeLink(selected) && (
            <PhoneActionButton
              onClick={() => {
                openObjectLink(editor, selected.id, container.current, notify);
                phone.update({ menu: null });
                focusBoard();
              }}
            >
              Open link
            </PhoneActionButton>
          )}
          {selected.v === 1 && isLinkableType(selected.type) && !writeReason && (
            <PhoneActionButton
              reason={
                editableNode(editor.session.snapshot().scene.nodes, selected.id)
                  ? undefined
                  : "This object is locked"
              }
              onClick={() => {
                phone.update({ menu: null });
                objectLinks.edit(selected.id);
              }}
            >
              Link…
            </PhoneActionButton>
          )}
          <PhoneActionButton
            onClick={() => {
              phone.details(selected.id);
            }}
          >
            Details
          </PhoneActionButton>
          <PhoneActionButton
            onClick={() => {
              phone.update({ menu: null });
              onOpenSize();
            }}
          >
            Position and size…
          </PhoneActionButton>
          {frameTargets(editor.session.snapshot().scene.nodes, selected).length > 0 && (
            <PhoneActionButton
              reason={writeReason}
              onClick={() => {
                phone.update({ menu: "frames" });
              }}
            >
              Move to frame
            </PhoneActionButton>
          )}
          <PhoneActionButton
            reason={writeReason ?? reasonFor(availability?.move)}
            onClick={() => {
              phone.update({ menu: "move" });
            }}
          >
            Move by
          </PhoneActionButton>
          <PhoneActionButton
            reason={reasonFor(availability?.duplicate)}
            onClick={() => {
              finish("core.node.duplicate", { ids });
            }}
          >
            Duplicate
          </PhoneActionButton>
          <PhoneActionButton
            reason={reasonFor(
              editor.availability("core.lock.set", { ids, locked: !selected.locked }),
            )}
            onClick={() => {
              finish(
                "core.lock.set",
                { ids, locked: !selected.locked },
                `${selected.locked ? "Unlocked" : "Locked"} ${objectCount(ids.length)}`,
              );
            }}
          >
            {selected.locked ? "Unlock" : "Lock"}
          </PhoneActionButton>
          <PhoneActionButton
            variant="danger"
            reason={reasonFor(availability?.delete)}
            onClick={() => {
              finish("core.node.delete", { ids }, `Deleted ${objectCount(ids.length)}`);
            }}
          >
            Delete
          </PhoneActionButton>
          {canvasTools && (
            <PhoneActionButton
              reason={
                writeReason ??
                (editor
                  .shape(selected.type)
                  ?.geometry.ports(selected)
                  .some(({ accepts }) => accepts !== "in")
                  ? undefined
                  : "This object has no available port")
              }
              onClick={() => {
                phone.connectFrom(selected);
                focusBoard();
              }}
            >
              Connect to…
            </PhoneActionButton>
          )}
        </>
      );
      break;
    case "frames":
      entries =
        selected &&
        frameTargets(editor.session.snapshot().scene.nodes, selected).map((frame) => {
          const { input, availability } = frameMove(editor, selected.id, frame.id);
          return (
            <PhoneActionButton
              key={frame.id}
              reason={reasonFor(availability)}
              visibleReason
              onClick={() => {
                finish(MOVE_TO_FRAME, input, `Moved to ${sectionName(frame)}`);
              }}
            >
              {sectionName(frame)}
            </PhoneActionButton>
          );
        });
      break;
    case "arrange":
      entries = (
        <>
          <PhoneActionButton
            reason={reasonFor(availability?.align)}
            onClick={() => {
              if (run("core.arrange.align", { ids, mode: "left" })) phone.update({ menu: null });
            }}
          >
            Align left
          </PhoneActionButton>
          <PhoneActionButton
            reason={reasonFor(availability?.group)}
            onClick={() => {
              if (run("core.group.create", { ids })) phone.update({ menu: null });
            }}
          >
            Group
          </PhoneActionButton>
        </>
      );
      break;
    case "move":
      entries = (
        <MoveBy
          ids={ids}
          reason={writeReason ?? reasonFor(availability?.move)}
          move={(selection, x, y) =>
            run("core.node.move", { ids: [...selection], delta: { x, y } })
          }
          close={() => {
            phone.update({ menu: null });
            focusBoard();
          }}
        />
      );
      break;
    case "ports":
      entries = phone.read().ports.map(({ id, title, endpoint }) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            phone.choosePort(endpoint);
            focusBoard();
          }}
        >
          {title}
        </button>
      ));
      break;
    case "connect-targets": {
      const scene = editor.session.snapshot().scene;
      const source = scene.nodes.find(({ id }) => id === phone.read().source?.node);
      entries = source && (
        <ConnectTargetList
          editor={editor}
          scene={scene}
          source={source}
          choose={(node) => {
            phone.chooseConnectionTarget(node);
          }}
        />
      );
      break;
    }
  }
  return (
    <Dialog
      container={container}
      open
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        const active = container.current?.ownerDocument.activeElement;
        if (active instanceof HTMLElement && container.current?.contains(active))
          opener.current = active;
        heading.current?.focus({ preventScroll: true });
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (escaped.current) {
          const target =
            menu === "move"
              ? container.current?.querySelector<HTMLElement>("[data-move-trigger]")
              : opener.current;
          target?.focus({ preventScroll: true });
        }
      }}
      onEscapeKeyDown={(event) => {
        event.preventDefault();
        if (event.isComposing) return;
        phone.back();
        escaped.current = phone.read().menu === null;
      }}
    >
      <section className="blanco-phone-sheet" data-height="half" data-phone-menu={menu}>
        <header className="blanco-phone-sheet-title">
          <Button
            variant="ghost"
            className="blanco-phone-back"
            aria-label="Back"
            onClick={() => {
              phone.back();
              if (!phone.read().menu) focusBoard();
            }}
          >
            <Icon icon={ChevronLeft} />
          </Button>
          <DialogTitle>
            <h2 ref={heading} tabIndex={-1}>
              {titles[menu]}
            </h2>
          </DialogTitle>
        </header>
        <div className="blanco-phone-body blanco-phone-menu">{entries}</div>
      </section>
    </Dialog>
  );
}

function PhoneTools({
  className,
  insertActions,
  moreActions,
  phoneComment,
  phonePluginTools = [],
  followSelection,
}: PhoneToolbarProps): ReactNode {
  const { editor, phone, penPreferences, keepPlacing } = useBoardContext();
  const keepPlacingActive = useSyncExternalStore(
    useCallback((listener) => keepPlacing.subscribe(listener), [keepPlacing]),
    keepPlacing.read,
  );
  const penStyle = useSyncExternalStore(
    useCallback((listener) => penPreferences.subscribe(listener), [penPreferences]),
    penPreferences.read,
  );
  const [penColorOpen, setPenColorOpen] = useState(false);
  const penStyleButton = useRef<HTMLButtonElement>(null);
  const notify = useNotify();
  const { objectLinks } = useBoardContext();
  const { state: search } = useSearchState();
  const sections = useSections();
  const [poseOpen, setPoseOpen] = useState(false);
  const [poseDialog, setPoseDialog] = useState<HTMLElement | null>(null);
  const poseHeading = useRef<HTMLHeadingElement>(null);
  const state = useSyncExternalStore(phone.subscribe, phone.read, phone.read);
  useEffect(() => {
    if (state.mode !== "pen") setPenColorOpen(false);
  }, [state.mode]);
  const selectionIds = useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view().selection, [editor]),
  );
  const scene = useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
  const canvasTools = !followSelection;
  const readAvailability = useCallback(() => readPhoneAvailability(editor), [editor]);
  const availability = useAvailabilitySnapshot(editor, readAvailability);
  const dockVisible =
    state.mode !== "pen" &&
    state.mode !== "plugin" &&
    state.mode !== "connect" &&
    state.mode !== "multiple";
  const readHistory = useCallback(() => readHistoryAvailability(editor), [editor]);
  const history = useAvailabilitySnapshot(
    editor,
    dockVisible || state.menu === "more" ? readHistory : undefined,
  );
  const readFit = useCallback(
    () => editor.availability("core.view.fit", { target: "board" }),
    [editor],
  );
  const fit = useAvailabilitySnapshot(
    editor,
    canvasTools && state.menu === "more" ? readFit : undefined,
  );
  const writeReason = reasonFor(availability?.sticky);
  const writable = writeReason === undefined;
  const root = useRef<HTMLDivElement>(null);
  const penStylePanelId = useId();
  const latestRun = useRef(0);
  const area = useVisualArea();
  usePhoneDialogLayout(poseDialog, area);
  const keyboard = phoneKeyboardVisible(area);
  const style = {
    "--phone-visual-height": `${String(area.height)}px`,
    "--phone-keyboard": `${String(area.bottom)}px`,
  } as CSSProperties;
  const stage = (): HTMLElement | null | undefined =>
    root.current?.closest("[data-blanco-board]")?.querySelector<HTMLElement>("[data-blanco-stage]");
  const focusBoard = (): void => {
    const target = stage() ?? root.current?.querySelector<HTMLElement>(".blanco-phone-bar button");
    target?.focus({ preventScroll: true });
  };
  const run = (id: string, input: JsonValue, message?: string): boolean => {
    const action =
      id === BOARD_SHORTCUT_IDS.undo ? "undo" : id === BOARD_SHORTCUT_IDS.redo ? "redo" : undefined;
    if (action !== undefined) phone.update({ message: "" });
    const result =
      id === "core.view.fit"
        ? fitWorkspace(editor, root.current, "board", "touch")
        : editor.execute(id, input, "touch");
    if (!result.ok) {
      latestRun.current++;
      phone.report(result.problem);
      return false;
    }
    if (id === "core.node.duplicate")
      message = `Duplicated ${objectCount(result.value.affected.length)}`;
    const invocation = action !== undefined || message ? ++latestRun.current : undefined;
    if (message) {
      const notifyCurrent: typeof notify = (text, options) => {
        if (invocation === latestRun.current) notify(text, options);
      };
      void notifyAfterCommand(editor, notifyCurrent, result.value, message);
    }
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok) phone.report(settled.problem);
      else if (action !== undefined && invocation === latestRun.current)
        phone.update({ message: historyFeedback(action, settled.value) });
    });
    return true;
  };
  const selection = selectionIds[0];
  useEffect(() => {
    if (
      followSelection &&
      state.mode === "select" &&
      selectionIds.length === 1 &&
      selection &&
      selection !== state.target
    )
      phone.select(selection);
  }, [followSelection, phone, selection, state.mode, state.target, selectionIds.length]);
  const ids = useMemo(() => selectedNodes(scene, selectionIds), [scene, selectionIds]);
  const node = scene.nodes.find((candidate) => candidate.id === state.target);
  const edge = scene.edges.find((candidate) => candidate.id === state.target);
  const selected =
    selectionIds.length === 1
      ? scene.nodes.find((candidate) => candidate.id === selection)
      : undefined;
  const connectors = useMemo(
    () => selectedConnectors(scene.edges, selectionIds),
    [scene.edges, selectionIds],
  );
  const selectedEdge = selectionIds.length === 1 && scene.edges.some(({ id }) => id === selection);
  const details = selectedEdge || (selected && !selected.type.startsWith("core."));
  const selectionBar =
    (!!selected || selectedEdge || connectors.length > 0) &&
    state.mode === "select" &&
    !state.editingSticky &&
    state.sheet !== "full";
  const hasFrames = selected && frameTargets(scene.nodes, selected).length > 0;
  const openMore = () => {
    phone.update({ menu: "more" });
  };
  const leaveTool = () => {
    phone.mode("select");
    focusBoard();
  };
  return (
    <div
      className={["blanco-phone", className].filter(Boolean).join(" ")}
      ref={root}
      style={style}
      data-keyboard={keyboard}
      data-moving={state.menu === "move" || undefined}
      data-selection-bar={selectionBar || undefined}
    >
      <PaletteCommands
        entries={[
          {
            id: "move-to-frame",
            label: "Move to frame…",
            available:
              writable &&
              !!selected &&
              frameTargets(scene.nodes, selected).some(
                (frame) => frameMove(editor, selected.id, frame.id).availability.available,
              ),
            run: () => {
              phone.update({ menu: "frames" });
            },
          },
        ]}
      />
      {state.message && (
        <output className="blanco-phone-message" aria-label="Phone board feedback">
          {state.message}
        </output>
      )}
      {state.connection && selectionIds.includes(state.connection.id) && (
        <SelectedConnectorFocus
          editor={editor}
          key={state.connection.id}
          name={state.connection.name}
        />
      )}
      {state.mode === "pen" || state.mode === "plugin" ? (
        <div
          className="blanco-phone-bar"
          role="toolbar"
          aria-label={state.mode === "pen" ? "Pen tools" : "Placement tools"}
          onKeyDown={(event) => {
            if (
              state.mode === "pen" &&
              penColorOpen &&
              event.key === "Escape" &&
              !event.nativeEvent.isComposing &&
              !event.defaultPrevented
            ) {
              event.preventDefault();
              event.stopPropagation();
              setPenColorOpen(false);
              penStyleButton.current?.focus();
            }
          }}
        >
          <span role="status">{state.mode === "pen" ? "Pen" : state.pluginLabel}</span>
          {state.mode === "plugin" && editor.view().tool === BOARD_SHORTCUT_IDS.highlighter && (
            <MarkerOptions preferences={penPreferences} />
          )}
          {state.mode === "pen" && (
            <>
              <PenPresets preferences={penPreferences} phone />
              <Button
                ref={penStyleButton}
                variant="ghost"
                aria-label="Pen style"
                aria-haspopup="dialog"
                aria-expanded={penColorOpen}
                aria-controls={penColorOpen ? penStylePanelId : undefined}
                onClick={() => {
                  setPenColorOpen((open) => !open);
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-block",
                    width: size.space["4"],
                    height: size.space["4"],
                    borderRadius: "50%",
                    background: colorChoice(penStyle.stroke).sample,
                    border: `${String(size.space["1"] / 4)}px solid currentColor`,
                  }}
                />
                Pen style
              </Button>
              {penColorOpen && (
                <div
                  id={penStylePanelId}
                  className="blanco-pen-panel"
                  role="dialog"
                  aria-label="Pen style options"
                >
                  <PenWidthControl value={penStyle.width} onChange={penPreferences.setWidth} />
                  <ColorPicker
                    kind="pen"
                    current={penStyle.stroke}
                    supportsCustom={false}
                    apply={(_field, choice) => {
                      if (typeof choice === "string") {
                        penPreferences.setStroke(choice);
                        setPenColorOpen(false);
                      }
                    }}
                  />
                </div>
              )}
            </>
          )}
          <Button
            className="blanco-phone-primary"
            onClick={() => {
              setPenColorOpen(false);
              leaveTool();
            }}
          >
            Done
          </Button>
        </div>
      ) : state.mode === "connect" ? (
        <div className="blanco-phone-bar" role="toolbar" aria-label="Connector tools">
          <button
            type="button"
            onClick={() => {
              leaveTool();
            }}
          >
            Cancel
          </button>
          <span role="status">
            {state.source ? "Tap the target" : "Tap the source"} or place a free endpoint
          </span>
          {state.source?.node !== undefined && (
            <Button
              variant="ghost"
              onClick={() => {
                phone.update({ menu: "connect-targets" });
              }}
            >
              Choose by name
            </Button>
          )}
        </div>
      ) : state.mode === "multiple" ? (
        <div className="blanco-phone-bar" role="toolbar" aria-label="Selection tools">
          <span>{String(selectionIds.length)} selected</span>
          <button
            type="button"
            onClick={() => {
              phone.mode("select");
              focusBoard();
            }}
          >
            Done
          </button>
          {writable && connectors.length > 0 && (
            <ConnectorStyleControls edges={connectors} phoneRoot={root} />
          )}
          {writable && connectors.length === 0 && (
            <>
              <PhoneActionButton
                reason={ids.length < 2 ? "Select at least two objects" : undefined}
                onClick={() => {
                  phone.update({ menu: "arrange" });
                }}
              >
                Arrange
              </PhoneActionButton>
              <PhoneActionButton
                data-move-trigger
                reason={ids.length ? reasonFor(availability?.move) : "Select an object to move"}
                onClick={() => {
                  phone.update({ menu: "move" });
                }}
              >
                Move by
              </PhoneActionButton>
              <PhoneActionButton
                reason={reasonFor(availability?.duplicate)}
                onClick={() => {
                  run("core.node.duplicate", { ids });
                }}
              >
                Duplicate
              </PhoneActionButton>
              <PhoneActionButton
                variant="danger"
                reason={reasonFor(availability?.delete)}
                onClick={() => {
                  run("core.node.delete", { ids }, `Deleted ${objectCount(ids.length)}`);
                }}
              >
                Delete
              </PhoneActionButton>
            </>
          )}
        </div>
      ) : (
        <>
          {canvasTools && (
            <button
              className="blanco-phone-fit"
              type="button"
              onClick={() => {
                run("core.view.fit", { target: "board" });
              }}
            >
              <Icon icon={Maximize} /> Fit
            </button>
          )}
          <div
            className="blanco-phone-bar blanco-phone-dock"
            role="toolbar"
            aria-label="Phone tools"
          >
            <button
              className="blanco-phone-select"
              type="button"
              aria-pressed={state.mode === "select" || state.mode === "pan"}
              onClick={() => {
                phone.mode(state.mode === "select" ? "pan" : "select");
                focusBoard();
              }}
            >
              <Icon icon={state.mode === "pan" ? Hand : MousePointer2} />
              {state.mode === "pan" ? "Pan" : "Select"}
            </button>
            {canvasTools && (
              <PhoneActionButton
                className="blanco-phone-sticky"
                reason={writeReason}
                aria-pressed={state.mode === "sticky"}
                onClick={() => {
                  if (state.mode === "sticky") leaveTool();
                  else {
                    phone.mode("sticky");
                    focusBoard();
                  }
                }}
              >
                <Icon icon={StickyNote} /> Sticky
              </PhoneActionButton>
            )}
            {phoneComment && (
              <button
                className="blanco-phone-comment"
                type="button"
                aria-pressed={phoneComment.active}
                onClick={phoneComment.onClick}
              >
                <Icon icon={MessageCircle} /> Comment
              </button>
            )}
            <button
              className="blanco-phone-more"
              type="button"
              data-blanco-phone-more=""
              aria-pressed={state.mode === "place"}
              aria-expanded={state.menu === "more"}
              onClick={openMore}
            >
              <Icon icon={Ellipsis} /> More
            </button>
            {historyActions.map(({ id, action, label, icon }) => (
              <PhoneActionButton
                key={id}
                className="blanco-phone-history"
                aria-label={label}
                reason={reasonFor(history?.[action])}
                onClick={() => {
                  run(id, {});
                }}
              >
                <Icon icon={icon} /> <span className="blanco-phone-dock-label">{label}</span>
              </PhoneActionButton>
            ))}
          </div>
          {(state.mode === "sticky" || (state.mode === "place" && state.placeType)) && (
            <div className="blanco-phone-tool-hint" role="region" aria-label="Placement options">
              <PlacementChips type={state.placeType ?? "core.sticky"} />
              <span role="status">
                {PLACE_HINTS[state.placeType ?? "core.sticky"] ?? "Tap to place"}
              </span>
              {state.mode === "sticky" && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={keepPlacingActive}
                  style={{ minWidth: 44, minHeight: 44 }}
                  onClick={() => {
                    keepPlacing.set(!keepPlacingActive);
                  }}
                >
                  Keep placing
                </button>
              )}
            </div>
          )}
          {selection && selectionBar && (
            <div className="blanco-phone-selection" role="toolbar" aria-label="Object actions">
              {connectors.length > 0 && writable && (
                <ConnectorStyleControls edges={connectors} phoneRoot={root} />
              )}
              <PhoneActionButton
                reason={
                  details
                    ? undefined
                    : (writeReason ??
                      (editableNode(scene.nodes, selection) ? undefined : "This object is locked"))
                }
                onClick={() => {
                  if (details) phone.details(selection);
                  else phone.inspect(selection, true);
                }}
              >
                {details ? "Details" : "Edit"}
              </PhoneActionButton>
              {selected && (
                <PhoneActionButton
                  onClick={() => {
                    setPoseOpen(true);
                  }}
                >
                  Size
                </PhoneActionButton>
              )}
              {selected?.v === 1 && isLinkableType(selected.type) && !writeReason && (
                <PhoneActionButton
                  reason={
                    editableNode(scene.nodes, selected.id) ? undefined : "This object is locked"
                  }
                  onClick={() => {
                    objectLinks.edit(selected.id);
                  }}
                >
                  Link
                </PhoneActionButton>
              )}
              {selected && hasFrames && (
                <PhoneActionButton
                  reason={writeReason}
                  aria-label="Move to frame"
                  title="Move to frame"
                  onClick={() => {
                    phone.update({ menu: "frames" });
                  }}
                >
                  <Icon icon={Frame} />
                </PhoneActionButton>
              )}
              {selected && (
                <PhoneActionButton
                  aria-label="More selection actions"
                  data-move-trigger
                  onClick={() => {
                    phone.update({ menu: "selection" });
                  }}
                >
                  Actions
                </PhoneActionButton>
              )}
            </div>
          )}
        </>
      )}
      {selected && (
        <Dialog
          open={poseOpen}
          container={root}
          onOpenChange={setPoseOpen}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            poseHeading.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            focusBoard();
          }}
        >
          <section ref={setPoseDialog} className="blanco-pose-dialog">
            <DialogTitle>
              <h2 ref={poseHeading} tabIndex={-1}>
                Position and size
              </h2>
            </DialogTitle>
            <PoseEditor
              key={selected.id}
              editor={editor}
              node={selected}
              writable={writable && !!editableNode(scene.nodes, selected.id)}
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
      {state.target && state.sheet !== "closed" && (
        <PhoneSheet
          key={state.target}
          container={root}
          phone={phone}
          editor={editor}
          target={state.target}
          node={node}
          edge={edge}
          keyboard={keyboard}
          viewportHeight={area.height}
          hidden={state.menu !== null || search !== null || sections.mode !== "closed"}
          restoreFocus={() => {
            if (followSelection) {
              editor.execute("core.select.clear", {}, "touch");
              phone.update({ target: null });
            }
            focusBoard();
          }}
        />
      )}
      {state.menu && !search && sections.mode === "closed" && (
        <PhoneMenuSheet
          key={state.menu}
          container={root}
          menu={state.menu}
          editor={editor}
          phone={phone}
          ids={ids}
          writeReason={writeReason}
          availability={availability}
          moreAvailability={{ ...history, fit }}
          canvasTools={canvasTools}
          run={run}
          focusBoard={focusBoard}
          insertActions={insertActions}
          moreActions={moreActions}
          selected={selected}
          pluginTools={phonePluginTools}
          onOpenSize={() => {
            setPoseOpen(true);
          }}
        />
      )}
    </div>
  );
}

/** Default phone chrome for a host that supplies its own canvas or desktop toolbar. */
export function PhoneToolbar(props: PhoneToolbarProps): ReactNode {
  return usePhoneLayout() ? <PhoneTools {...props} /> : null;
}
