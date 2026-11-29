import { useCallback, useSyncExternalStore } from "react";
import type { Editor } from "@blanco/editor";
import type { Scene } from "@blanco/model";

export function useScene(editor: Editor): Scene {
  return useSyncExternalStore(
    useCallback((cb) => editor.session.subscribe(cb), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
}

export function useStatus(editor: Editor): ReturnType<Editor["session"]["status"]>["kind"] {
  return useSyncExternalStore(
    useCallback((cb) => editor.session.subscribeStatus(cb), [editor]),
    useCallback(() => editor.session.status().kind, [editor]),
  );
}
