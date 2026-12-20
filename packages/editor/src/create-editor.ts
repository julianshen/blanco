import { orderedSections, reconcilePresentation } from "./sections";
import { validateObjectInput } from "./object-commands";
import { runCleanups } from "./cleanup";
import { HISTORY_STACK_LIMIT } from "@blanco/model";
import type { Cleanup, Id, JsonValue, Op, Result, Role } from "@blanco/model";
import type { Receipt, Session } from "@blanco/session";
import {
  createCorePlugin,
  VIEW_COMMAND_IDS,
  presentationView,
  validateCoreInput,
} from "./commands";
import type {
  Availability,
  Camera,
  CommandContext,
  CommandOutcome,
  CommandSource,
  CreateEditor,
  Editor,
  Plugin,
  Preview,
  ToolContext,
  ToolPointer,
  ViewState,
} from "./contracts";
import { createEditorRegistry } from "./registry";

const INITIAL_VIEW: ViewState = {
  camera: { zoom: 1, offsetX: 0, offsetY: 0 },
  selection: [],
  focus: null,
  tool: "core.select",
  groupPath: [],
  following: null,
  presentation: null,
};

function roleRank(role: Role): number {
  switch (role) {
    case "owner":
      return 4;
    case "editor":
      return 3;
    case "commenter":
      return 2;
    case "viewer":
      return 1;
  }
}

function effectiveRole(session: Session, narrowed?: Role): Role {
  return narrowed && roleRank(narrowed) < roleRank(session.role) ? narrowed : session.role;
}

function isReadOnlyView(session: Session, narrowed?: Role): boolean {
  const role = effectiveRole(session, narrowed);
  const kind = session.status().kind;
  return (
    role === "viewer" ||
    role === "commenter" ||
    kind === "read-only" ||
    kind === "closed" ||
    kind === "opening"
  );
}

type ViewDep =
  | "cameraZoom"
  | "cameraTranslate"
  | "viewport"
  | "selection"
  | "groupPath"
  | "tool"
  | "focus"
  | "grid"
  | "following"
  | "previousCamera"
  | "presentation";

interface CachedAvailability {
  readonly result: Availability;
  readonly deps: ReadonlySet<ViewDep>;
  readonly historyTarget?: string | null;
}

function canonicalInputKey(value: JsonValue | undefined): string {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalInputKey(item)).join(",")}]`;
  const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalInputKey(v)}`).join(",")}}`;
}

function sameIds(a: readonly Id[], b: readonly Id[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * Creates an isolated `Editor` for one mounted view on `session` (arch p4, D-05).
 * Never stores module-level mutable state and never closes `session` on `dispose`. [draft]
 */
export const createEditor: CreateEditor = (
  session: Session,
  options: { readonly plugins: readonly Plugin[]; readonly newId: () => Id; readonly role?: Role },
): Editor => {
  let viewState: ViewState = {
    ...INITIAL_VIEW,
    camera: { ...INITIAL_VIEW.camera },
    selection: [],
    groupPath: [],
  };
  let guideCandidates: CommandContext["guideCandidates"];
  let viewport: { readonly width: number; readonly height: number } | null = null;
  let currentPreview: Preview | null = null;
  let previousCamera: Camera | null = null;
  const duplicateCameras = new Map<string, Camera>();
  const groupSelections = new Map<string, { before: readonly Id[]; after: readonly Id[] }>();
  let disposed = false;
  let toolGeneration = 0;

  const viewListeners = new Set<(view: ViewState) => void>();
  const previewListeners = new Set<(preview: Preview | null) => void>();
  const viewportListeners = new Set<() => void>();
  const availabilityListeners = new Set<() => void>();
  const registry = createEditorRegistry();
  const availabilityCache = new Map<string, Map<string, CachedAvailability>>();
  let activeAvailabilityDeps: Set<ViewDep> | null = null;
  let availabilityPending = false;

  const notifyAvailability = (): void => {
    if (disposed || availabilityPending) return;
    availabilityPending = true;
    queueMicrotask(() => {
      availabilityPending = false;
      if (disposed) return;
      for (const listener of [...availabilityListeners]) {
        listener();
      }
    });
  };

  const invalidateAllAvailability = (): void => {
    availabilityCache.clear();
    notifyAvailability();
  };

  const invalidateViewDeps = (changedDeps: readonly ViewDep[]): void => {
    if (changedDeps.length === 0) return;
    let cleared = false;
    for (const [commandId, byInput] of availabilityCache) {
      for (const [inputKey, entry] of byInput) {
        if (changedDeps.some((dep) => entry.deps.has(dep))) {
          byInput.delete(inputKey);
          cleared = true;
        }
      }
      if (byInput.size === 0) availabilityCache.delete(commandId);
    }
    if (cleared) notifyAvailability();
  };

  const setPreview = (preview: Preview | null): void => {
    currentPreview = preview;
    if (disposed) return;
    for (const listener of [...previewListeners]) {
      listener(currentPreview);
    }
  };

  const setView = (patch: Partial<ViewState>): void => {
    if (disposed) return;
    const prev = viewState;
    viewState = { ...viewState, ...patch };
    if (!sameIds(prev.selection, viewState.selection)) {
      invalidateAllAvailability();
    } else {
      const changedDeps: ViewDep[] = [];
      if (prev.camera.zoom !== viewState.camera.zoom) changedDeps.push("cameraZoom");
      if (
        prev.camera.offsetX !== viewState.camera.offsetX ||
        prev.camera.offsetY !== viewState.camera.offsetY
      ) {
        changedDeps.push("cameraTranslate");
      }
      if (!sameIds(prev.groupPath, viewState.groupPath)) changedDeps.push("groupPath");
      if (prev.tool !== viewState.tool) changedDeps.push("tool");
      if (prev.focus !== viewState.focus) changedDeps.push("focus");
      if (prev.grid !== viewState.grid) changedDeps.push("grid");
      if (prev.following !== viewState.following) changedDeps.push("following");
      if (prev.presentation !== viewState.presentation) changedDeps.push("presentation");
      invalidateViewDeps(changedDeps);
    }
    for (const listener of [...viewListeners]) {
      listener(viewState);
    }
  };

  const commandContext = (): CommandContext => ({
    session,
    view: viewState,
    setView,
    shape: (type) => registry.shapes.get(type),
    viewport,
    newId: options.newId,
    ...(guideCandidates ? { guideCandidates } : {}),
  });

  const toolContext = (): ToolContext => {
    const generation = toolGeneration;
    const active = (): boolean => !disposed && generation === toolGeneration;
    return {
      ...commandContext(),
      setView: (patch) => {
        if (active()) setView(patch);
      },
      setPreview: (preview) => {
        if (active()) setPreview(preview);
      },
      commit(ops: readonly Op[], description: string): Result<Receipt> {
        if (!active())
          return {
            ok: false,
            problem: {
              code: "UNAVAILABLE",
              message: "Tool context is no longer active",
              requestId: "editor",
              retryable: false,
            },
          };
        try {
          if (isReadOnlyView(session, options.role))
            return {
              ok: false,
              problem: {
                code: "PERMISSION_DENIED",
                message: "Cannot commit in a read-only view",
                requestId: "editor",
                retryable: false,
              },
            };
          return session.submit(ops, { description });
        } finally {
          setPreview(null);
        }
      },
    };
  };

  const cancelActiveTool = (): void => {
    const active = registry.tools.get(viewState.tool);
    const context = toolContext();
    toolGeneration++;
    try {
      active?.cancel(context);
    } finally {
      if (currentPreview !== null) setPreview(null);
    }
  };

  const corePlugin = createCorePlugin({
    notifyViewport: () => {
      for (const listener of viewportListeners) listener();
    },
    hasPreviousCamera: () => {
      activeAvailabilityDeps?.add("previousCamera");
      return previousCamera !== null;
    },
    pushPreviousCamera: (camera) => {
      const wasPresent = previousCamera !== null;
      previousCamera = camera;
      if (!wasPresent) invalidateViewDeps(["previousCamera"]);
    },
    popPreviousCamera: () => {
      const cam = previousCamera;
      previousCamera = null;
      if (cam !== null) invalidateViewDeps(["previousCamera"]);
      return cam;
    },
    hasTool: (toolId) => registry.tools.has(toolId),
    cancelActiveTool,
  });

  const handleToolRemoved = (toolId: string): void => {
    if (viewState.tool === toolId) {
      try {
        if (!disposed) cancelActiveTool();
      } finally {
        setView({ tool: "core.select" });
      }
    }
  };

  const onRegistryChange = (removedCommandId?: string): void => {
    if (removedCommandId !== undefined) availabilityCache.delete(removedCommandId);
    invalidateAllAvailability();
  };

  registry.activateBuiltIn(corePlugin, session, handleToolRemoved, onRegistryChange);
  registry.activateAll(options.plugins, session, handleToolRemoved, onRegistryChange);

  const unsubscribeSession = session.subscribe((change) => {
    if (disposed) return;
    const nodeIds = new Set<Id>(change.snapshot.scene.nodes.map((n) => n.id));
    const objectIds = new Set([...nodeIds, ...change.snapshot.scene.edges.map((edge) => edge.id)]);
    const nextSelection = viewState.selection.filter((id) => objectIds.has(id));
    const firstMissing = viewState.groupPath.findIndex((id) => !nodeIds.has(id));
    const nextGroupPath =
      firstMissing === -1 ? viewState.groupPath : viewState.groupPath.slice(0, firstMissing);

    const cursor = viewState.presentation;
    if (cursor) {
      const order = orderedSections(change.snapshot.scene).map(({ id }) => id);
      setView({
        selection: nextSelection,
        groupPath: nextGroupPath,
        ...presentationView(commandContext(), reconcilePresentation(cursor, order)),
      });
    } else if (
      nextSelection.length !== viewState.selection.length ||
      nextGroupPath.length !== viewState.groupPath.length
    ) {
      setView({ selection: nextSelection, groupPath: nextGroupPath });
    }
    invalidateAllAvailability();
  });
  const unsubscribeStatus = session.subscribeStatus(() => {
    invalidateAllAvailability();
  });
  const unsubscribeHistory = session.history?.subscribe(() => {
    invalidateAllAvailability();
  });

  const recordingContext = (deps: Set<ViewDep>): CommandContext => {
    const base = commandContext();
    const baseView = base.view;
    const recordedCamera: Camera = {
      get zoom() {
        deps.add("cameraZoom");
        return baseView.camera.zoom;
      },
      get offsetX() {
        deps.add("cameraTranslate");
        return baseView.camera.offsetX;
      },
      get offsetY() {
        deps.add("cameraTranslate");
        return baseView.camera.offsetY;
      },
    };
    const recordedView: ViewState = {
      get grid() {
        deps.add("grid");
        return baseView.grid;
      },
      get camera() {
        return recordedCamera;
      },
      get selection() {
        deps.add("selection");
        return baseView.selection;
      },
      get focus() {
        deps.add("focus");
        return baseView.focus;
      },
      get tool() {
        deps.add("tool");
        return baseView.tool;
      },
      get groupPath() {
        deps.add("groupPath");
        return baseView.groupPath;
      },
      get presentation() {
        deps.add("presentation");
        return baseView.presentation;
      },
      get following() {
        deps.add("following");
        return baseView.following;
      },
    };
    return {
      ...base,
      view: recordedView,
      get viewport() {
        deps.add("viewport");
        return base.viewport;
      },
    };
  };

  const checkAvailability = (commandId: string, input: JsonValue): Availability => {
    const def = registry.commands.get(commandId);
    if (def === undefined) {
      return { available: false, reason: `Unknown command ${commandId}` };
    }
    const inputKey = canonicalInputKey(input);
    const currentHistoryTarget =
      commandId === "core.history.undo"
        ? (session.history?.undoTarget() ?? null)
        : commandId === "core.history.redo"
          ? (session.history?.redoTarget() ?? null)
          : undefined;
    let byInput = availabilityCache.get(commandId);
    const cached = byInput?.get(inputKey);
    if (cached !== undefined && cached.historyTarget === currentHistoryTarget) {
      return cached.result;
    }

    const deps = new Set<ViewDep>();
    let result: Availability;
    if (!VIEW_COMMAND_IDS.has(commandId) && isReadOnlyView(session, options.role)) {
      result = { available: false, reason: "Session is read-only" };
    } else {
      const previousDeps = activeAvailabilityDeps;
      activeAvailabilityDeps = deps;
      try {
        result = def.availability(recordingContext(deps), input);
      } finally {
        activeAvailabilityDeps = previousDeps;
      }
    }
    if (!byInput) {
      byInput = new Map();
      availabilityCache.set(commandId, byInput);
    }
    byInput.set(inputKey, {
      result,
      deps,
      ...(currentHistoryTarget !== undefined ? { historyTarget: currentHistoryTarget } : {}),
    });
    return result;
  };

  return {
    session,
    view: () => viewState,
    registerGuideIndex(query) {
      guideCandidates = query;
      return () => {
        if (guideCandidates === query) guideCandidates = undefined;
      };
    },
    setGrid(grid) {
      if (
        viewState.grid?.mode !== grid.mode ||
        viewState.grid.snap !== grid.snap ||
        viewState.grid.guides !== grid.guides ||
        viewState.grid.dimensions !== grid.dimensions ||
        viewState.grid.wheel !== grid.wheel ||
        viewState.grid.minimap !== grid.minimap
      )
        setView({ grid: { ...grid } });
    },
    shape: (type) => registry.shapes.get(type),
    painter: (type) => registry.painters.get(type),
    subscribeView(listener): Cleanup {
      if (disposed) return () => undefined;
      viewListeners.add(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        viewListeners.delete(listener);
      };
    },
    pluginStatus: () => [...registry.statuses],
    setViewport(size) {
      const changed = viewport?.width !== size.width || viewport.height !== size.height;
      if (changed) {
        viewport = size;
        for (const listener of viewportListeners) listener();
        invalidateViewDeps(["viewport"]);
        const cursor = viewState.presentation;
        if (cursor) setView(presentationView(commandContext(), cursor));
      }
    },
    preview: () => currentPreview,
    toolTransforms: () => registry.tools.get(viewState.tool)?.transform === true,
    viewport: () => viewport,
    subscribeViewport(listener) {
      if (!disposed) viewportListeners.add(listener);
      return () => {
        viewportListeners.delete(listener);
      };
    },
    subscribePreview(listener): Cleanup {
      if (disposed) return () => undefined;
      previewListeners.add(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        previewListeners.delete(listener);
      };
    },
    pointer(phase: "down" | "move" | "up" | "cancel", pointer: ToolPointer) {
      if (disposed) return;
      const tool = registry.tools.get(viewState.tool);
      if (tool === undefined) return;
      const ctx = toolContext();
      switch (phase) {
        case "down":
          tool.onPointerDown(ctx, pointer);
          break;
        case "move":
          tool.onPointerMove(ctx, pointer);
          break;
        case "up":
          tool.onPointerUp(ctx, pointer);
          break;
        case "cancel":
          cancelActiveTool();
          break;
      }
    },
    availability: checkAvailability,
    subscribeAvailability(listener): Cleanup {
      if (disposed) return () => undefined;
      availabilityListeners.add(listener);
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        availabilityListeners.delete(listener);
      };
    },
    estimate(commandId, input) {
      return registry.commands.get(commandId)?.estimate?.(commandContext(), input) ?? null;
    },
    execute(commandId: string, input: JsonValue, _source: CommandSource): Result<CommandOutcome> {
      const def = registry.commands.get(commandId);
      if (def === undefined) {
        return {
          ok: false,
          problem: {
            code: "NOT_FOUND",
            message: `Unknown command ${commandId}`,
            requestId: "editor",
            retryable: false,
          },
        };
      }
      const invalid = validateCoreInput(commandId, input, viewport);
      if (invalid !== null) return invalid;
      const invalidObject = validateObjectInput(commandId, commandContext(), input);
      if (invalidObject !== null) return invalidObject;
      const avail = checkAvailability(commandId, input);
      if (!avail.available) {
        return {
          ok: false,
          problem: {
            code: "RULE_VIOLATION",
            message: avail.reason,
            requestId: "editor",
            retryable: false,
          },
        };
      }
      const before = viewState.camera;
      const undoTarget = commandId === "core.history.undo" ? session.history?.undoTarget() : null;
      const redoTarget = commandId === "core.history.redo" ? session.history?.redoTarget() : null;
      const selectionBefore = viewState.selection;
      const result = def.run(commandContext(), input);
      const receipt = result.ok && result.value.receipt;
      if (receipt && commandId === "core.node.duplicate" && before !== viewState.camera) {
        duplicateCameras.set(receipt.txnId, before);
        const oldest = duplicateCameras.keys().next();
        if (duplicateCameras.size > HISTORY_STACK_LIMIT && !oldest.done)
          duplicateCameras.delete(oldest.value);
      }
      if (receipt && (commandId === "core.group.create" || commandId === "core.group.dissolve")) {
        const selection = { before: selectionBefore, after: viewState.selection };
        groupSelections.set(receipt.txnId, selection);
        const oldest = groupSelections.keys().next();
        if (groupSelections.size > HISTORY_STACK_LIMIT && !oldest.done)
          groupSelections.delete(oldest.value);
      }
      const historyTarget = undoTarget ?? redoTarget;
      const savedSelection = historyTarget && groupSelections.get(historyTarget);
      if (receipt && savedSelection) {
        const atSubmit = viewState.selection;
        const restore = undoTarget ? savedSelection.before : savedSelection.after;
        void receipt.settled.then((settlement) => {
          if (disposed || !settlement.ok || settlement.value.outcome !== "applied") return;
          const scene = session.snapshot().scene;
          const live = new Set([...scene.nodes, ...scene.edges].map((n) => n.id));
          if (
            sameIds(
              viewState.selection,
              atSubmit.filter((id) => live.has(id)),
            )
          )
            setView({ selection: restore.filter((id) => live.has(id)) });
        });
      }
      const previous = undoTarget && duplicateCameras.get(undoTarget);
      if (receipt && previous) {
        const atUndo = viewState.camera;
        void receipt.settled.then((settlement) => {
          if (
            !disposed &&
            settlement.ok &&
            settlement.value.outcome === "applied" &&
            viewState.camera === atUndo
          )
            setView({ camera: previous });
        });
      }
      return result;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      runCleanups([
        () => {
          viewportListeners.clear();
          viewListeners.clear();
          previewListeners.clear();
          availabilityListeners.clear();
        },
        unsubscribeHistory ?? (() => undefined),
        unsubscribeStatus,
        unsubscribeSession,
        () => {
          registry.dispose();
        },
        cancelActiveTool,
      ]);
    },
  };
};
