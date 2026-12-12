/**
 * Editor, command, tool and plugin registration contracts.
 * Source: architecture spec p4, p7 to p10 and product spec p13.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type {
  Capability,
  Cleanup,
  Id,
  JsonValue,
  Op,
  Point,
  Problem,
  Result,
  Role,
  SceneEdge,
  SceneNode,
  TextAddress,
} from "@blanco/model";
import type { DomainRules, ShapeDefinition } from "@blanco/rules";
import type { Bounds, GuideLine, GridPreferences } from "@blanco/geometry";

/** Re-exported so rendering packages, which may not import `@blanco/rules`, can name them. */
export type { Port, ShapeDefinition, ShapeGeometry } from "@blanco/rules";
import type { Receipt, Session } from "@blanco/session";

/** screenCss = world * zoom + offset. [arch p5] */
export interface Camera {
  readonly zoom: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface PresentationCursor {
  readonly id: Id;
  readonly order: readonly Id[];
  readonly previous: Pick<ViewState, "camera" | "selection">;
}

/** Per-view state. Never shared between editors. [arch p4] */
export interface ViewState {
  readonly camera: Camera;
  readonly selection: readonly Id[];
  readonly focus: TextAddress | null;
  readonly tool: string;
  /** The group currently entered, innermost last. [product p5 E-02] */
  readonly groupPath: readonly Id[];
  readonly following: Id | null;
  readonly presentation: PresentationCursor | null;
  readonly grid?: GridPreferences | undefined;
}

/** Why a command cannot run now. Shown in the panel. [arch p8] */
export type Availability =
  { readonly available: true } | { readonly available: false; readonly reason: string };

/** Where a command was invoked from. [product p13 "command ID, input and source"] */
export type CommandSource = "toolbar" | "keyboard" | "touch" | "menu" | "host" | "plugin";

/** [arch p8 "A view-only command can return no receipt. Writes return Receipt."] */
export interface CommandOutcome {
  readonly affected: readonly Id[];
  readonly receipt?: Receipt;
  /** Every receipt when the command split into several transactions; `receipt` is the last. [draft, arch p24] */
  readonly batch?: readonly Receipt[];
  /** Objects the command left alone, with why, for example locked nodes (E-02). [draft] */
  readonly skipped?: readonly { readonly id: Id; readonly reason: string }[];
  /**
   * Set when a split command stopped early. The receipts in `batch` were accepted and stay; the
   * shared `undoGroup` undoes them together. [draft]
   */
  readonly incomplete?: Problem;
}

export type GuideCandidates = (
  area: Bounds,
) => readonly (Bounds & { id: Id; parentId: Id | null })[];

export interface CommandContext {
  readonly guideCandidates?: GuideCandidates;
  readonly session: Session;
  readonly view: ViewState;
  setView(patch: Partial<ViewState>): void;
  /** The shape registered for a type in this editor, if any. [draft] */
  shape(type: string): ShapeDefinition | undefined;
  /** A new globally unique id from the host's generator. [arch p9 "a stable ID"; draft] */
  newId(): Id;
  /** Size of this view's canvas in CSS pixels, or null before the host reports it. [draft] */
  readonly viewport: { readonly width: number; readonly height: number } | null;
}

/** Load state of one plugin in one editor. [product p11 P-05 "The failing object is identified"; shape is draft] */
export interface PluginStatus {
  readonly id: string;
  readonly state: "active" | "failed" | "inactive";
  readonly problem?: Problem;
}

/** [product p13 registerCommand; arch p9] */
export interface CommandDefinition {
  /** Namespaced. Built-ins use `core.*`. [arch p9] */
  readonly id: string;
  /** Human-readable history description. [product p11 P-03] */
  describe(input: JsonValue): string;
  availability(context: CommandContext, input: JsonValue): Availability;
  /** Size of the action before it runs, for previewing an oversized one. [arch p24 "preview the batch count and undo scope"; draft] */
  estimate?(
    context: CommandContext,
    input: JsonValue,
  ): { readonly transactions: number; readonly operations: number };
  run(context: CommandContext, input: JsonValue): Result<CommandOutcome>;
}

/** Pointer input in world coordinates. [arch p7] */
export interface ToolPointer {
  readonly world: Point;
  readonly pointerType: "mouse" | "touch" | "pen";
  readonly buttons: number;
  readonly modifiers: { readonly shift: boolean; readonly alt: boolean; readonly meta: boolean };
  /**
   * Nodes and edges under the pointer, topmost first, from the renderer's spatial index and
   * hit testing (arch p4 puts both in the rendering layer). Empty over blank canvas. [draft]
   */
  readonly targets: readonly Id[];
}

/**
 * Uncommitted gesture state of one view, drawn by the interaction overlay. Never submitted and
 * never in history (hard rule 6). Nodes and edges here replace or add to the scene for drawing
 * only. [arch p7 "Intermediate drag frames stay out of history"; shape is draft]
 */
export interface Preview {
  /** World-space pointer anchor and measured boxes for the transient size readout. */
  readonly dimensions?: {
    readonly anchor: Point;
    readonly action: "resize" | "create";
    readonly boxes: readonly { minX: number; minY: number; maxX: number; maxY: number }[];
  };
  /** Existing ink faded until the eraser gesture ends. */
  readonly fadedInk?: readonly Id[];
  readonly guides?: readonly GuideLine[];
  readonly nodes: readonly SceneNode[];
  readonly edges: readonly SceneEdge[];
  /** Section that would adopt the single dragged object at this pointer position. */
  readonly dropTarget?: Id;
  readonly connector?:
    | { readonly kind: "ports"; readonly points: readonly Point[] }
    | {
        readonly kind: "path";
        readonly a: Point;
        readonly b: Point;
        readonly receivingNode?: Id;
        readonly route?: "straight" | "elbow";
        readonly endArrow?: "none" | "arrow";
      };
  /** Selection rectangle in world coordinates. */
  readonly marquee?: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
}

/** What a tool may do. [draft] */
export interface ToolContext extends CommandContext {
  /** Replaces this view's preview. Null clears it. Coalesced to one per frame by the renderer. */
  setPreview(preview: Preview | null): void;
  /** Submits one transaction on release and clears the preview. [arch p7 "Release commits one atomic transaction"] */
  commit(ops: readonly Op[], description: string): Result<Receipt>;
}

/** idle, pointing, then dragging, connecting or selecting, then commit or cancel. [arch p7] */
export interface ToolDefinition {
  readonly id: string;
  /**
   * This tool owns the selection's transform handles: the renderer draws them and the tool
   * resolves corner, edge and rotate gestures against them. [draft, G-17]
   */
  readonly transform?: boolean;
  onPointerDown(context: ToolContext, pointer: ToolPointer): void;
  onPointerMove(context: ToolContext, pointer: ToolPointer): void;
  onPointerUp(context: ToolContext, pointer: ToolPointer): void;
  /** Called on pointercancel, tool switch and view disposal. Must leave no preview. [arch p7] */
  cancel(context: ToolContext): void;
}

/**
 * Creates the editor of one mount. [arch p4 "Each mount creates an Editor and ViewState"; the
 * signature is draft]. The caller disposes the editor. Disposing it never closes the session:
 * "the session owner closes the Session".
 */
export type CreateEditor = (
  session: Session,
  options: {
    readonly plugins: readonly Plugin[];
    /** Globally unique ids. The editor never makes its own. [draft] */
    readonly newId: () => Id;
    /**
     * Narrows the session role for this view, never raises it. Write commands follow the lower
     * of the two. [arch p11 "An SDK display identity cannot elevate permissions"; draft]
     */
    readonly role?: Role;
  },
) => Editor;

/** One mounted view. [arch p4, p8] */
export interface Editor {
  readonly session: Session;
  view(): ViewState;
  /** Supplies visible guide candidates for a bounded query. Cleanup detaches this registration. */
  registerGuideIndex(query: GuideCandidates): Cleanup;
  /** Updates this editor's personal grid settings without submitting a transaction. */
  setGrid(grid: GridPreferences): void;
  subscribeView(listener: (view: ViewState) => void): Cleanup;
  /** The shape registered for a type in this editor. Renderers use it for bounds and hit tests. [draft] */
  shape(type: string): ShapeDefinition | undefined;
  /** The painter registered for a type, if any. Renderers fall back to their own or a placeholder. [draft] */
  painter(type: string): ShapePainter | undefined;
  /** One entry per plugin passed to `createEditor`, in that order. [draft] */
  pluginStatus(): readonly PluginStatus[];
  /** The host reports the canvas size in CSS pixels. Fit may temporarily use its unobstructed bounds before publishing the actual size. [draft] */
  setViewport(size: { readonly width: number; readonly height: number }, mode?: "temporary"): void;
  /** The canvas size last reported via `setViewport`, or null before the first report. [draft] */
  viewport(): { readonly width: number; readonly height: number } | null;
  /** Notifies after the reported viewport dimensions change. [draft] */
  subscribeViewport(listener: () => void): Cleanup;
  /** The active tool's preview, or null. [draft] */
  preview(): Preview | null;
  subscribePreview(listener: (preview: Preview | null) => void): Cleanup;
  /** Routes pointer input to the active tool. The host converts screen to world first. [draft] */
  pointer(phase: "down" | "move" | "up" | "cancel", pointer: ToolPointer): void;
  /**
   * Whether the active tool owns the selection's transform handles, so the renderer draws them.
   * [draft, G-17]
   */
  toolTransforms(): boolean;
  availability(commandId: string, input: JsonValue): Availability;
  /**
   * Called when anything that can change command availability changes: the view, the scene,
   * the session status, the history targets or the plugins. Hosts re-read `availability`. [draft]
   */
  subscribeAvailability(listener: () => void): Cleanup;
  /** Size of a command before it runs, or null when the command defines no estimate. [draft, arch p24] */
  estimate(
    commandId: string,
    input: JsonValue,
  ): { readonly transactions: number; readonly operations: number } | null;
  /**
   * Runs a registered command by id. Personal undo and redo are the commands
   * `core.history.undo` and `core.history.redo`; their settlement carries `applied`, `partial`
   * or `noop` and the skipped fields. [arch p8, p15; the ids are draft]
   */
  execute(commandId: string, input: JsonValue, source: CommandSource): Result<CommandOutcome>;
  /** Releases this view's subscriptions, tools and camera. Safe to repeat. [arch p4] */
  dispose(): void;
}

/** [arch p10 manifest] */
export interface Manifest {
  readonly id: string;
  readonly version: string;
  readonly sdkMajor: number;
  readonly shapeTypes: readonly string[];
  readonly commands: readonly string[];
  /** Capabilities without which the plugin cannot load. */
  readonly requires: readonly Capability[];
  /** Capabilities the plugin uses when present. */
  readonly optional: readonly Capability[];
}

/**
 * One drawing instruction, in the node's local coordinates. Colours are theme colour token names
 * and text sizes theme type token names, so no renderer type appears here (hard rule 2).
 * [arch p10 "Paint paths, text and images via PaintPort"; shape is draft]
 */
export type PaintItem =
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly radius?: number;
      readonly dash?: readonly number[];
    }
  | {
      readonly kind: "ellipse";
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
    }
  | {
      readonly kind: "path";
      /** Flat x, y pairs. */
      readonly points: readonly number[];
      readonly closed?: boolean;
      readonly fill?: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
      readonly dash?: readonly number[];
      readonly arrow?: "start" | "end" | "both";
    }
  | {
      readonly kind: "text";
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly text: string;
      readonly size?: string;
      readonly color?: string;
      readonly align?: "left" | "center" | "right";
      readonly weight?: "normal" | "bold";
    }
  | {
      readonly kind: "image";
      readonly assetId: Id;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    };

/** Pure: same node and detail, same items. "summary" is drawn when zoomed out (arch p7). [draft] */
export type ShapePainter = (node: SceneNode, detail: "full" | "summary") => readonly PaintItem[];

/** [arch p10 "Registry registers shapes, tools and commands"] */
export interface Registry {
  /** Each call reports a conflict if the id exists. [product p13] */
  registerShape(definition: ShapeDefinition): Result<Cleanup>;
  registerTool(definition: ToolDefinition): Result<Cleanup>;
  registerCommand(definition: CommandDefinition): Result<Cleanup>;
  registerRules(rules: DomainRules): Result<Cleanup>;
  /** Paints a shape type the plugin registered. [arch p10 PaintPort; draft] */
  registerPainter(type: string, painter: ShapePainter): Result<Cleanup>;
}

/** What the host passes in `plugins`. [arch p10] */
export interface Plugin {
  readonly manifest: Manifest;
  /** Returns one cleanup for everything it registered. */
  activate(registry: Registry): Result<Cleanup>;
}
