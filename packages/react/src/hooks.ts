import { useCallback, useRef, useSyncExternalStore } from "react";
import type { CommandOutcome, CommandSource, Editor } from "@blanco/editor";
import type { Id, JsonValue, Result, SceneNode } from "@blanco/model";
import { executeWithProblemReporting, useBoardContext } from "./board-provider";

/** The nearest provider's editor. [product p13, arch p8] */
export function useEditor(): Editor {
  return useBoardContext().editor;
}

/** Subscribes to this view's selection only. [arch p8] */
export function useSelection(): readonly Id[] {
  const editor = useEditor();
  const cache = useRef<{ editor: Editor; selection: readonly Id[] }>({
    editor,
    selection: editor.view().selection,
  });
  if (cache.current.editor !== editor) {
    cache.current = { editor, selection: editor.view().selection };
  }
  const subscribe = useCallback(
    (listener: () => void) =>
      editor.subscribeView((view) => {
        const next = view.selection;
        const prev = cache.current.selection;
        if (prev.length === next.length && prev.every((id, i) => id === next[i])) return;
        cache.current = { editor, selection: next };
        listener();
      }),
    [editor],
  );
  const getSnapshot = useCallback(() => cache.current.selection, []);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Subscribes to one object. Stable reference while unchanged. [arch p8] */
export function useShape(id: Id): SceneNode | undefined {
  const { shapeStore } = useBoardContext();
  return useSyncExternalStore(
    useCallback((listener: () => void) => shapeStore.subscribe(id, listener), [shapeStore, id]),
    useCallback(() => shapeStore.get(id), [shapeStore, id]),
    useCallback(() => shapeStore.get(id), [shapeStore, id]),
  );
}

/**
 * Command runner that reports problems via provider `onProblem`. [draft]
 * Role narrowing (arch p11) is enforced by the editor created for the provider.
 */
export function useCommand(
  id: string,
): (input: JsonValue, source: CommandSource) => Result<CommandOutcome> {
  const { editor, onProblem } = useBoardContext();
  return useCallback(
    (input: JsonValue, source: CommandSource) =>
      executeWithProblemReporting(editor, id, input, source, onProblem),
    [editor, onProblem, id],
  );
}
