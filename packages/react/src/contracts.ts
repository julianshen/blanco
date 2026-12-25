/**
 * React host contracts. Source: product spec p13, architecture spec p4, p8, p10.
 *
 * Moved from the draft contract set (docs/specs/revisions.md R-17). Tags on each declaration:
 * [arch pN] or [product pN] means the name or rule is on that page. [draft] means the spec
 * requires the concept and does not give this name or shape.
 */

import type { ComponentType, ReactNode } from "react";
import type { Editor, Plugin } from "@blanco/editor";
import type { GridPreferences } from "@blanco/geometry";
import type { Cleanup, Id, Problem, Result, Role, SceneNode } from "@blanco/model";
import type { Session } from "@blanco/session";

/** Overridable colour tokens. Names follow docs/design/tokens.json. [product p13 "brand colors"] */
export type Theme = Readonly<Record<string, string>>;

/** A host may share its personal board settings across panes of the same board. */
export interface GridPreferenceStore {
  readonly personalKey?: string;
  read(): GridPreferences;
  subscribe(listener: () => void): Cleanup;
  set(grid: GridPreferences): void;
}

/** [product p13 "The host supplies locale, theme, role, session and plugins"] */
export interface BoardProviderProps {
  /** [draft] Persistent, assertively announced host feedback. Toasts still show beside it. An empty value clears the lane slot. */
  readonly assertiveNotice?: string | null;
  /**
   * The provider creates one editor for this mount and disposes it on unmount. It never closes
   * the session, which belongs to whoever opened it. [arch p4]
   */
  readonly session: Session;
  readonly plugins: readonly Plugin[];
  /** Globally unique ids for new objects. Defaults to `newId()` (`crypto.randomUUID()` with `getRandomValues` fallback). [draft] */
  readonly newId?: () => Id;
  /** BCP 47 tag. */
  readonly locale?: string;
  /** Replaces default strings by key. [product p13 "strings"] */
  readonly strings?: Readonly<Record<string, string>>;
  readonly theme?: Theme;
  /** Narrows the session role for this view. It can never raise it. [arch p11] */
  readonly role?: Role;
  /** Remaps shortcuts by command id. [product p13] */
  readonly shortcuts?: Readonly<Record<string, string>>;
  readonly gridPreferences?: GridPreferenceStore;
  readonly onProblem?: (problem: Problem) => void;
  readonly children: ReactNode;
}

/** Props every replaceable panel receives. [arch p10 PresentationRegistry] */
export interface PanelProps {
  readonly editor: Editor;
  readonly selection: readonly Id[];
  readonly surface: "sidebar" | "sheet";
}

/** Props a plugin view receives for one node. [arch p10 "register a dedicated view"] */
export interface ShapeViewProps {
  readonly node: SceneNode;
  readonly selected: boolean;
  readonly editing: boolean;
  /** Current zoom, for level-of-detail decisions. [arch p7] */
  readonly zoom: number;
}

/** [arch p10 "PresentationRegistry registers React views, desktop panels and phone sheets"] */
export interface PresentationRegistry {
  registerView(type: string, view: ComponentType<ShapeViewProps>): Result<Cleanup>;
  registerPanel(
    id: string,
    panel: {
      readonly appliesTo: (selection: readonly SceneNode[]) => boolean;
      readonly sidebar: ComponentType<PanelProps>;
      readonly sheet: ComponentType<PanelProps>;
      readonly title: string;
    },
  ): Result<Cleanup>;
}

/** A plugin with a presentation layer. [arch p10] */
export interface PresentationPlugin extends Plugin {
  present(registry: PresentationRegistry): Result<Cleanup>;
}

/** Empty-board choices, including the first-sticky shortcut. [R-28 G-34, product p4] */
export interface EmptyBoardProps {
  readonly className?: string;
  readonly onAddObject?: (() => void) | undefined;
  readonly onChooseExample?: (() => void) | undefined;
}

/** Composable parts. [product p13] */
export interface BoardComponents {
  readonly Canvas: ComponentType<{
    readonly className?: string;
    /** Take unclaimed focus on open. Defaults to false for embedded boards. [draft, Q-04] */
    readonly autoFocus?: boolean;
    /** Mount the selection style bar. Defaults to true. [draft, R-28] */
    readonly selectionBar?: boolean;
  }>;
  readonly Toolbar: ComponentType<{ readonly className?: string }>;
  readonly Inspector: ComponentType<{ readonly className?: string }>;
  /** Keyboard-navigable object list by section. [product p25 Q-03] */
  readonly ObjectList: ComponentType<{ readonly className?: string }>;
  /** Empty-board prompts and the first-sticky action. [R-28 G-34] */
  readonly Empty: ComponentType<EmptyBoardProps>;
}

/** Hook signatures. [product p13, arch p8] */
export interface Hooks {
  /** The nearest provider's editor. */
  useEditor(): Editor;
  /** Subscribes to this view's selection only. [arch p8] */
  useSelection(): readonly Id[];
  /** Subscribes to one object. Keeps the same reference while it is unchanged. [arch p8] */
  useShape(id: Id): SceneNode | undefined;
}

/** The complete default UI. [product p13 "Whiteboard"] */
export type WhiteboardProps = Omit<BoardProviderProps, "children">;
