import type { Editor } from "@blanco/editor";
import type { Cleanup, Id } from "@blanco/model";
import { useOptionalBoardContext } from "./board-provider";

export interface FocusTargets {
  register(editor: Editor, focus: (id: Id) => boolean): Cleanup;
  focus(editor: Editor, id: Id): boolean;
}

/** Registers or focuses an object control for the enclosing BoardProvider's editor. */
export function useFocusTargets(): FocusTargets | null {
  return useOptionalBoardContext()?.focusTargets ?? null;
}
