import { useCallback, useSyncExternalStore } from "react";
import type { Editor, ViewState } from "@blanco/editor";

export function useScene(editor: Editor): ReturnType<Editor["session"]["snapshot"]>["scene"] {
  return useSyncExternalStore(
    useCallback((listen) => editor.session.subscribe(listen), [editor]),
    useCallback(() => editor.session.snapshot().scene, [editor]),
  );
}

export function useView(editor: Editor): ViewState {
  return useSyncExternalStore(
    useCallback((listen) => editor.subscribeView(listen), [editor]),
    useCallback(() => editor.view(), [editor]),
  );
}

export function useStatus(editor: Editor): ReturnType<Editor["session"]["status"]>["kind"] {
  return useSyncExternalStore(
    useCallback((listen) => editor.session.subscribeStatus(listen), [editor]),
    useCallback(() => editor.session.status().kind, [editor]),
  );
}
