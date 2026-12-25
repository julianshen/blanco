import { PhotoAttachmentScope, PhotoAttachmentFeedback } from "./photo-attachments";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  createEditor,
  type CommandOutcome,
  type CommandSource,
  type Editor,
  type Plugin,
} from "@blanco/editor";
import {
  composeTransforms,
  invertTransform,
  poseToTransform,
  transformToPose,
  type GridPreferences,
} from "@blanco/geometry";
import { nodeTransform } from "./phone-geometry";
import {
  newId,
  UNTITLED_SECTION,
  type Cleanup,
  type Id,
  type JsonValue,
  type Problem,
  type Result,
  type Role,
  type SceneNode,
} from "@blanco/model";
import type { Session } from "@blanco/session";
import { BoardRoot } from "./board-chrome";
import { chromeTools } from "./chrome-actions";
import { createPlacementColours, type PlacementColours } from "./placement-colours";
import { createPenPreferences, type PenPreferences } from "./pen-options";
import {
  createKeepPlacingStore,
  placeToolId,
  TEXT_TOOL_ID,
  type KeepPlacingStore,
  type PlaceableType,
  type PlacePose,
} from "./place-tool";
import { createObjectLinks } from "./object-links";
import { ObjectLinkDialog } from "./object-link-dialog";
import { createConnectorGesture, type ConnectorGesture } from "./connector-gesture";
import { createCanvasEditing, fitCreatedText, EDIT_TEXT_ID } from "./canvas-editing";
import { createPanelStore, type PanelStore } from "./panels";
import type { BoardProviderProps, GridPreferenceStore, PresentationPlugin } from "./contracts";
import { createPhoneInteraction, PHONE_TOOL, type PhoneInteraction } from "./phone-interaction";
import type { FocusTargets } from "./focus-targets";
import { createViewPresence, type ViewPresence } from "./presence";
import { createChangeAttributionStore, type ChangeAttributionStore } from "./change-attribution";

export interface ShapeStore {
  get(id: Id): SceneNode | undefined;
  subscribe(id: Id, listener: () => void): Cleanup;
  dispose(): void;
}

interface BoardContextValue {
  readonly editor: Editor;
  readonly setGrid: (grid: GridPreferences) => void;
  readonly attribution: ChangeAttributionStore;
  readonly shapeStore: ShapeStore;
  readonly panelStore: PanelStore;
  readonly onProblem: ((problem: Problem) => void) | undefined;
  readonly subscribeProblem: (listener: (problem: Problem) => void) => () => void;
  readonly role: Role;
  readonly clearTextFocus: () => void;
  readonly phone: PhoneInteraction;
  readonly placementColours: PlacementColours;
  readonly penPreferences: PenPreferences;
  readonly keepPlacing: KeepPlacingStore;
  readonly placeNode: (
    type: PlaceableType,
    pose: Pick<PlacePose, "x" | "y"> & Partial<Pick<PlacePose, "w" | "h">>,
    dragged: boolean,
    source: CommandSource,
    space?: "world" | "local",
    textEditor?: "canvas" | "sheet",
  ) => Result<{
    readonly affected: readonly Id[];
    readonly receipt?: { readonly settled: Promise<Result<unknown>> };
  }>;
  readonly objectLinks: ReturnType<typeof createObjectLinks>;
  readonly connector: ConnectorGesture;
  readonly selectTool: string;
  readonly focusTargets: FocusTargets;
  readonly presence: ViewPresence | undefined;
}

const BoardContext = createContext<BoardContextValue | null>(null);

function defaultNewId(): Id {
  return newId();
}

function effectiveRole(sessionRole: Role, narrowedRole: Role | undefined): Role {
  const rank = (r: Role): number =>
    r === "owner" ? 4 : r === "editor" ? 3 : r === "commenter" ? 2 : 1;
  return narrowedRole && rank(narrowedRole) < rank(sessionRole) ? narrowedRole : sessionRole;
}

export function canWriteWithRole(sessionRole: Role, narrowedRole: Role | undefined): boolean {
  const effective = effectiveRole(sessionRole, narrowedRole);
  return effective === "owner" || effective === "editor";
}

export function createShapeStore(editor: Editor): ShapeStore {
  const listenersById = new Map<Id, Set<() => void>>();
  const cache = new Map<Id, SceneNode | undefined>();
  let scene = editor.session.snapshot().scene;

  const getNode = (id: Id): SceneNode | undefined => scene.nodes.find((n) => n.id === id);

  const notify = (ids: Iterable<Id>): void => {
    const notified = new Set<() => void>();
    for (const id of ids) {
      const listeners = listenersById.get(id);
      if (!listeners) continue;
      for (const listener of listeners) {
        if (notified.has(listener)) continue;
        notified.add(listener);
        listener();
      }
    }
  };

  const unsubscribe = editor.session.subscribe((change) => {
    scene = change.snapshot.scene;
    const changed: Id[] = [];
    const ids = change.affected.length > 0 ? change.affected : [...cache.keys()];
    for (const id of new Set([...ids, ...cache.keys()])) {
      if (!cache.has(id)) continue;
      const next = getNode(id);
      if (cache.get(id) !== next) {
        cache.set(id, next);
        changed.push(id);
      }
    }
    if (changed.length > 0) notify(changed);
  });

  return {
    get(id) {
      if (!cache.has(id)) cache.set(id, getNode(id));
      return cache.get(id);
    },
    subscribe(id, listener) {
      if (!cache.has(id)) cache.set(id, getNode(id));
      let set = listenersById.get(id);
      if (!set) {
        set = new Set();
        listenersById.set(id, set);
      }
      set.add(listener);
      return () => {
        const current = listenersById.get(id);
        if (!current) return;
        current.delete(listener);
        if (current.size === 0) listenersById.delete(id);
      };
    },
    dispose() {
      unsubscribe();
      listenersById.clear();
      cache.clear();
    },
  };
}

interface Instance {
  editor: Editor;
  setGrid: (grid: GridPreferences) => void;
  stopGrid?: Cleanup;
  attribution: ChangeAttributionStore;
  phone: PhoneInteraction;
  placementColours: PlacementColours;
  penPreferences: PenPreferences;
  keepPlacing: KeepPlacingStore;
  subscribeProblem: (listener: (problem: Problem) => void) => () => void;
  placeNode: BoardContextValue["placeNode"];
  objectLinks: ReturnType<typeof createObjectLinks>;
  connector: ConnectorGesture;
  shapeStore: ShapeStore;
  panelStore: PanelStore;
  clearTextFocus: () => void;
  focusTargets: FocusTargets;
  presence: ViewPresence | undefined;
  disposeFocusTargets: Cleanup;
  disposePresentation: () => void;
}

function createInstance(
  session: Session,
  plugins: readonly Plugin[],
  newId: () => Id,
  role: Role | undefined,
  gridPreferences: GridPreferenceStore | undefined,
  selectTool: () => string,
): Instance {
  const panelStore = createPanelStore();
  const presentationCleanups: (() => void)[] = [];
  const targets = new Set<{ readonly focus: (id: Id) => boolean }>();
  let focusTargetsDisposed = false;
  const writable = (): boolean => {
    const status = session.status().kind;
    return (
      canWriteWithRole(session.role, role) &&
      status !== "read-only" &&
      status !== "closed" &&
      status !== "opening"
    );
  };
  const penPreferences = createPenPreferences(
    undefined,
    "blanco.pen:" + (gridPreferences?.personalKey ?? session.boardId),
  );
  const placementColours = createPlacementColours(
    "blanco.placement-colours:" + (gridPreferences?.personalKey ?? session.boardId),
  );
  const keepPlacing = createKeepPlacingStore();
  const problemListeners = new Set<(problem: Problem) => void>();
  const reportProblem = (problem: Problem): void => {
    for (const listener of problemListeners) listener(problem);
  };
  const phone = createPhoneInteraction(
    () => editor,
    writable,
    penPreferences.read,
    keepPlacing.read,
    placementColours.props,
  );
  const connector = createConnectorGesture(() => editor, selectTool);
  let newAutoText: Id | null = null;
  const placeNode: BoardContextValue["placeNode"] = (
    type,
    pose,
    dragged,
    source,
    space = "world",
    textEditor = "canvas",
  ) => {
    const parentId = editor.view().groupPath.at(-1) ?? null;
    let localPose: Pick<PlacePose, "x" | "y"> &
      Partial<Pick<PlacePose, "w" | "h">> & { r?: number } = pose;
    if (space === "world" && parentId !== null) {
      const inverse = invertTransform(
        nodeTransform(editor.session.snapshot().scene.nodes, parentId),
      );
      if (inverse.ok) {
        const w = pose.w ?? editor.shape(type)?.defaults().pose.w ?? 160;
        const h = pose.h ?? editor.shape(type)?.defaults().pose.h ?? 160;
        const transformed = transformToPose(
          composeTransforms(inverse.value, poseToTransform({ x: pose.x, y: pose.y, w, h, r: 0 })),
          { w, h },
        );
        if (transformed.ok) {
          localPose = type === "core.section" ? { ...transformed.value, r: 0 } : transformed.value;
        }
      }
    }
    const created = editor.execute(
      "core.node.create",
      {
        type,
        pose: localPose,
        props: placementColours.props(type),
        placement: source === "keyboard" ? "free" : "point",
        ...(source !== "keyboard" ? { exact: true } : {}),
        ...(type === "core.section" ? { texts: { title: UNTITLED_SECTION } } : {}),
      },
      source,
    );
    if (!created.ok) {
      reportProblem(created.problem);
      return created;
    }
    const createdId = created.value.affected[0];
    if (type === "core.text" && !dragged) {
      newAutoText = createdId ?? null;
    }
    if (!(type === "core.sticky" && keepPlacing.read()) && editor.view().tool !== PHONE_TOOL) {
      editor.execute("core.tool.set", { tool: selectTool() }, "host");
    }
    if (created.value.receipt) {
      void created.value.receipt.settled.then((settled) => {
        if (!settled.ok) {
          reportProblem(settled.problem);
          return;
        }
        if (textEditor === "canvas" && type === "core.section" && createdId !== undefined) {
          const selected = editor.view().selection;
          if (!focusTargetsDisposed && selected.length === 1 && selected[0] === createdId) {
            editor.execute(EDIT_TEXT_ID, createdId, "host");
          }
        }
      });
    }
    if (textEditor === "canvas" && type !== "core.section" && createdId !== undefined) {
      editor.execute(EDIT_TEXT_ID, createdId, "host");
    }
    return created;
  };
  const editing = createCanvasEditing(
    writable,
    (id) => {
      if (editor.view().tool === TEXT_TOOL_ID) {
        editor.execute("core.tool.set", { tool: selectTool() }, "host");
      }
      editor.execute(EDIT_TEXT_ID, id, "host");
    },
    {
      placementProps: placementColours.props,
      placeNode: (type, pose, dragged) => {
        placeNode(type, pose, dragged, "toolbar");
      },
    },
  );
  const editor = createEditor(session, {
    plugins: [
      phone.plugin,
      editing.plugin,
      chromeTools(
        (id, input, source) => {
          const result = editor.execute(id, input, source);
          if (!result.ok) reportProblem(result.problem);
          else
            void result.value.receipt?.settled.then((settled) => {
              if (!settled.ok) reportProblem(settled.problem);
            });
        },
        [connector.tool, ...connector.presetTools],
        penPreferences.read,
        penPreferences.marker,
        writable,
      ),
      ...plugins,
    ],
    newId,
    ...(role ? { role } : {}),
  });
  for (const plugin of plugins) {
    const status = editor.pluginStatus().find((s) => s.id === plugin.manifest.id);
    if (status && status.state !== "active") continue;
    const present = (plugin as Partial<PresentationPlugin>).present;
    if (typeof present !== "function") continue;
    const result = present(panelStore);
    if (result.ok) presentationCleanups.push(result.value);
  }
  if (gridPreferences) editor.setGrid(gridPreferences.read());
  const stopGrid = gridPreferences?.subscribe(() => {
    editor.setGrid(gridPreferences.read());
  });
  const stopPhoneView = editor.subscribeView(() => {
    const { target, creationCamera } = phone.read();
    const { selection } = editor.view();
    if (creationCamera && (selection.length !== 1 || selection[0] !== target)) {
      phone.update({ createdTarget: null, creationCamera: null });
    }
    if (editor.view().tool !== placeToolId("core.sticky") && phone.read().mode !== "sticky") {
      keepPlacing.set(false);
    }
  });
  const stopKeepPlacingPhone = phone.subscribe(() => {
    if (editor.view().tool !== placeToolId("core.sticky") && phone.read().mode !== "sticky") {
      keepPlacing.set(false);
    }
  });
  return {
    editor,
    setGrid: (grid) => {
      if (gridPreferences) gridPreferences.set(grid);
      else editor.setGrid(grid);
    },
    stopGrid: () => {
      stopGrid?.();
      stopPhoneView();
      stopKeepPlacingPhone();
    },
    attribution: createChangeAttributionStore(editor),
    phone,
    penPreferences,
    placementColours,
    keepPlacing,
    subscribeProblem: (listener) => {
      problemListeners.add(listener);
      return () => {
        problemListeners.delete(listener);
      };
    },
    placeNode,
    objectLinks: createObjectLinks(),
    connector,
    presence: session.presence ? createViewPresence(editor, session.presence) : undefined,
    shapeStore: createShapeStore(editor),
    panelStore,
    clearTextFocus: () => {
      const id = newAutoText;
      newAutoText = null;
      if (id) fitCreatedText(editor, id);
      editing.clear();
    },
    focusTargets: {
      register(requestedEditor, focus) {
        if (focusTargetsDisposed || requestedEditor !== editor) return () => undefined;
        const target = { focus };
        targets.add(target);
        return () => {
          targets.delete(target);
        };
      },
      focus(requestedEditor, id) {
        if (focusTargetsDisposed || requestedEditor !== editor) return false;
        for (const target of [...targets]) {
          if (targets.has(target) && target.focus(id)) return true;
        }
        return false;
      },
    },
    disposeFocusTargets() {
      focusTargetsDisposed = true;
      targets.clear();
    },
    disposePresentation: () => {
      for (const c of presentationCleanups.splice(0)) {
        try {
          c();
        } catch {
          // [draft] isolate presentation cleanup failures (RV25-11 hard rule 4).
        }
      }
    },
  };
}

function disposeInstance(instance: Instance): void {
  instance.stopGrid?.();
  instance.disposeFocusTargets();
  instance.attribution.dispose();
  instance.presence?.dispose();
  try {
    instance.disposePresentation();
  } finally {
    try {
      instance.shapeStore.dispose();
    } finally {
      instance.editor.dispose();
    }
  }
}

interface ActiveInstance extends Instance {
  readonly session: Session;
  readonly plugins: readonly Plugin[];
  readonly newId: () => Id;
  readonly role: Role | undefined;
  readonly gridPreferences: GridPreferenceStore | undefined;
}

/** The host may supply its own registered Select tool. [draft] */
export function BoardProvider(
  props: BoardProviderProps & { readonly selectTool?: string },
): ReactNode {
  const {
    session,
    plugins,
    newId = defaultNewId,
    role,
    shortcuts,
    selectTool = "core.select",
    onProblem,
    gridPreferences,
    children,
  } = props;
  const [active, setActive] = useState<ActiveInstance | null>(null);
  const selectToolRef = useRef(selectTool);
  useEffect(() => {
    selectToolRef.current = selectTool;
  }, [selectTool]);
  const subscribeSession = useCallback(
    (listener: () => void): Cleanup => {
      const stopStatus = session.subscribeStatus(listener);
      const stopScene = session.subscribe(listener);
      return () => {
        stopStatus();
        stopScene();
      };
    },
    [session],
  );
  const liveRole = useSyncExternalStore(
    subscribeSession,
    useCallback(() => effectiveRole(session.role, role), [session, role]),
  );
  const presenceAvailable = useSyncExternalStore(
    subscribeSession,
    useCallback(() => session.capabilities.includes("presence"), [session]),
  );

  useEffect(() => {
    const created = createInstance(
      session,
      plugins,
      newId,
      role,
      gridPreferences,
      () => selectToolRef.current,
    );
    setActive({ session, plugins, newId, role, gridPreferences, ...created });
    return () => {
      disposeInstance(created);
    };
  }, [session, plugins, newId, role, gridPreferences]);

  const ready =
    active !== null &&
    active.session === session &&
    active.plugins === plugins &&
    active.newId === newId &&
    active.role === role &&
    active.gridPreferences === gridPreferences;

  const value = useMemo<BoardContextValue | null>(
    () =>
      ready
        ? {
            editor: active.editor,
            setGrid: active.setGrid,
            attribution: active.attribution,
            phone: active.phone,
            penPreferences: active.penPreferences,
            placementColours: active.placementColours,
            keepPlacing: active.keepPlacing,
            subscribeProblem: active.subscribeProblem,
            placeNode: active.placeNode,
            connector: active.connector,
            objectLinks: active.objectLinks,
            selectTool,
            shapeStore: active.shapeStore,
            panelStore: active.panelStore,
            clearTextFocus: active.clearTextFocus,
            focusTargets: active.focusTargets,
            presence: presenceAvailable ? active.presence : undefined,
            onProblem,
            role: liveRole,
          }
        : null,
    [ready, active, onProblem, liveRole, presenceAvailable, selectTool],
  );

  if (!value) return null;
  return (
    <BoardContext.Provider value={value}>
      <BoardRoot
        assertiveNotice={props.assertiveNotice}
        editor={value.editor}
        attribution={value.attribution}
        phone={value.phone}
        presence={value.presence}
        role={value.role}
        selectTool={selectTool}
        shortcuts={shortcuts}
        onProblem={onProblem}
      >
        <PhotoAttachmentScope assets={session.assets}>
          {children}
          <PhotoAttachmentFeedback editor={value.editor} />
        </PhotoAttachmentScope>
        <ObjectLinkDialog />
      </BoardRoot>
    </BoardContext.Provider>
  );
}

export function useOptionalBoardContext(): BoardContextValue | null {
  return useContext(BoardContext);
}

export function useBoardContext(): BoardContextValue {
  const ctx = useOptionalBoardContext();
  if (!ctx) throw new Error("BoardProvider is missing");
  return ctx;
}

/** The host callback for reporting a board operation problem. [draft] */
export function useOnProblem(): ((problem: Problem) => void) | undefined {
  return useBoardContext().onProblem;
}

export function executeWithProblemReporting(
  editor: Editor,
  commandId: string,
  input: JsonValue,
  source: "toolbar" | "keyboard" | "touch" | "menu" | "host" | "plugin",
  onProblem: ((problem: Problem) => void) | undefined,
): Result<CommandOutcome> {
  const result = editor.execute(commandId, input, source);
  if (!result.ok) onProblem?.(result.problem);
  return result;
}
