import { validateObjectInput } from "./object-commands";
import { runCleanups } from "./cleanup";
import type { Cleanup, Id, JsonValue, Op, Result, Role } from "@blanco/model";
import type { Receipt, Session } from "@blanco/session";
import { createCorePlugin, VIEW_COMMAND_IDS, validateCoreInput } from "./commands";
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
  return role === "viewer" || role === "commenter" || session.status().kind === "read-only";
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
  let viewport: { readonly width: number; readonly height: number } | null = null;
  let currentPreview: Preview | null = null;
  let previousCamera: Camera | null = null;
  let disposed = false;
  let toolGeneration = 0;

  const viewListeners = new Set<(view: ViewState) => void>();
  const previewListeners = new Set<(preview: Preview | null) => void>();
  const availabilityListeners = new Set<() => void>();
  const registry = createEditorRegistry();
  let availabilityPending = false;
  let readsCamera = false;
  let readsViewport = false;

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

  const viewAffectsAvailability = (prev: ViewState, next: ViewState): boolean => {
    if (
      !sameIds(prev.selection, next.selection) ||
      !sameIds(prev.groupPath, next.groupPath) ||
      prev.tool !== next.tool
    ) {
      return true;
    }
    if (!readsCamera) return false;
    return (
      prev.camera.zoom !== next.camera.zoom ||
      prev.camera.offsetX !== next.camera.offsetX ||
      prev.camera.offsetY !== next.camera.offsetY
    );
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
    if (viewAffectsAvailability(prev, viewState)) {
      notifyAvailability();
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
    hasPreviousCamera: () => previousCamera !== null,
    pushPreviousCamera: (camera) => {
      previousCamera = camera;
    },
    popPreviousCamera: () => {
      const cam = previousCamera;
      previousCamera = null;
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

  registry.activateBuiltIn(corePlugin, session, handleToolRemoved, notifyAvailability);
  registry.activateAll(options.plugins, session, handleToolRemoved, notifyAvailability);

  const unsubscribeSession = session.subscribe((change) => {
    if (disposed) return;
    const nodeIds = new Set<Id>(change.snapshot.scene.nodes.map((n) => n.id));
    const objectIds = new Set([...nodeIds, ...change.snapshot.scene.edges.map((edge) => edge.id)]);
    const nextSelection = viewState.selection.filter((id) => objectIds.has(id));
    const firstMissing = viewState.groupPath.findIndex((id) => !nodeIds.has(id));
    const nextGroupPath =
      firstMissing === -1 ? viewState.groupPath : viewState.groupPath.slice(0, firstMissing);

    if (
      nextSelection.length !== viewState.selection.length ||
      nextGroupPath.length !== viewState.groupPath.length
    ) {
      setView({ selection: nextSelection, groupPath: nextGroupPath });
    } else {
      notifyAvailability();
    }
  });
  const unsubscribeStatus = session.subscribeStatus(() => {
    notifyAvailability();
  });
  const unsubscribeHistory = session.history?.subscribe(() => {
    notifyAvailability();
  });

  const availabilityContext = (): CommandContext => {
    const base = commandContext();
    const baseView = base.view;
    const trackedView: ViewState = {
      get camera() {
        readsCamera = true;
        return baseView.camera;
      },
      selection: baseView.selection,
      focus: baseView.focus,
      tool: baseView.tool,
      groupPath: baseView.groupPath,
      following: baseView.following,
    };
    return {
      ...base,
      view: trackedView,
      get viewport() {
        readsViewport = true;
        return base.viewport;
      },
    };
  };

  const checkAvailability = (commandId: string, input: JsonValue): Availability => {
    const def = registry.commands.get(commandId);
    if (def === undefined) {
      return { available: false, reason: `Unknown command ${commandId}` };
    }
    if (!VIEW_COMMAND_IDS.has(commandId) && isReadOnlyView(session, options.role)) {
      return { available: false, reason: "Session is read-only" };
    }
    return def.availability(availabilityContext(), input);
  };

  return {
    session,
    view: () => viewState,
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
      viewport = size;
      if (changed && readsViewport) notifyAvailability();
    },
    preview: () => currentPreview,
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
      return def.run(commandContext(), input);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      runCleanups([
        () => {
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
