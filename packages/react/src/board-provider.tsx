import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createEditor, type CommandOutcome, type Editor, type Plugin } from "@blanco/editor";
import type { Cleanup, Id, JsonValue, Problem, Result, Role, SceneNode } from "@blanco/model";
import type { Session } from "@blanco/session";
import type { BoardProviderProps } from "./contracts";

export interface ShapeStore {
  get(id: Id): SceneNode | undefined;
  subscribe(id: Id, listener: () => void): Cleanup;
  dispose(): void;
}

export interface BoardContextValue {
  readonly editor: Editor;
  readonly shapeStore: ShapeStore;
  readonly onProblem: ((problem: Problem) => void) | undefined;
  readonly role: Role | undefined;
}

const BoardContext = createContext<BoardContextValue | null>(null);

function defaultNewId(): Id {
  return crypto.randomUUID();
}

export function canWriteWithRole(sessionRole: Role, narrowedRole: Role | undefined): boolean {
  const rank = (r: Role): number =>
    r === "owner" ? 4 : r === "editor" ? 3 : r === "commenter" ? 2 : 1;
  const effective =
    narrowedRole && rank(narrowedRole) < rank(sessionRole) ? narrowedRole : sessionRole;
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
  shapeStore: ShapeStore;
}

function createInstance(
  session: Session,
  plugins: readonly Plugin[],
  newId: () => Id,
  role: Role | undefined,
): Instance {
  const editor = createEditor(session, role ? { plugins, newId, role } : { plugins, newId });
  return { editor, shapeStore: createShapeStore(editor) };
}

function disposeInstance(instance: Instance): void {
  instance.shapeStore.dispose();
  instance.editor.dispose();
}

interface ActiveInstance extends Instance {
  readonly session: Session;
  readonly plugins: readonly Plugin[];
  readonly newId: () => Id;
  readonly role: Role | undefined;
}

export function BoardProvider(props: BoardProviderProps): ReactNode {
  const { session, plugins, newId = defaultNewId, role, onProblem, children } = props;
  const [active, setActive] = useState<ActiveInstance | null>(null);

  useEffect(() => {
    const created = createInstance(session, plugins, newId, role);
    setActive({ session, plugins, newId, role, ...created });
    return () => {
      disposeInstance(created);
    };
  }, [session, plugins, newId, role]);

  const ready =
    active !== null &&
    active.session === session &&
    active.plugins === plugins &&
    active.newId === newId &&
    active.role === role;

  const value = useMemo<BoardContextValue | null>(
    () =>
      ready ? { editor: active.editor, shapeStore: active.shapeStore, onProblem, role } : null,
    [ready, active, onProblem, role],
  );

  if (!value) return null;
  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoardContext(): BoardContextValue {
  const ctx = useContext(BoardContext);
  if (!ctx) throw new Error("BoardProvider is missing");
  return ctx;
}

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
