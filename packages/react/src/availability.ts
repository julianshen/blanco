import type { Editor } from "@blanco/editor";
import { useLayoutEffect, useState } from "react";

/** Hydrate after render, then refresh from the editor's availability notifications. */
export function useAvailabilitySnapshot<T>(
  editor: Editor,
  read: (() => T) | undefined,
): T | undefined {
  const [snapshot, setSnapshot] = useState<{ readonly read: () => T; readonly value: T }>();

  useLayoutEffect(() => {
    if (!read) return;
    const refresh = (): void => {
      setSnapshot({ read, value: read() });
    };
    const stop = editor.subscribeAvailability(refresh);
    refresh();
    return stop;
  }, [editor, read]);

  return snapshot?.read === read ? snapshot?.value : undefined;
}
