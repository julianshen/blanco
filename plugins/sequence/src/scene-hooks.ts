import { useCallback, useSyncExternalStore } from "react";
import type { Editor, ViewState } from "@blanco/editor";
import type { Scene } from "@blanco/model";

export function useScene(editor: Editor): Scene {
  return useSyncExternalStore(
    useCallback((listener) => editor.session.subscribe(listener), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
}

export function useView(editor: Editor): ViewState {
  return useSyncExternalStore(
    useCallback((listener) => editor.subscribeView(listener), [editor]),
    useCallback(() => editor.view(), [editor]),
  );
}

export function useStatus(editor: Editor): ReturnType<Editor["session"]["status"]>["kind"] {
  return useSyncExternalStore(
    useCallback((listener) => editor.session.subscribeStatus(listener), [editor]),
    useCallback(() => editor.session.status().kind, [editor]),
  );
}
