import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Editor } from "@blanco/editor";
import { textKey, type TextAddress } from "@blanco/model";
import { sceneObject, useBoundScene } from "./bound-scene";
import { bindTextInput } from "./text-input";
import { useOptionalBoardContext } from "./board-provider";
import { bindRemoteField } from "./remote-field";

/** [draft] Bind one keyed input to session text, discarding unfinished drafts when its identity changes. */
export function useBoundText<
  T extends HTMLInputElement | HTMLTextAreaElement = HTMLTextAreaElement,
>(
  editor: Pick<Editor, "session">,
  address: TextAddress,
  options: {
    readonly writable?: boolean;
    readonly idleMs?: number;
    /** Allow anchor-based merging for disjoint edits while rejecting changes to the edited range. */
    readonly mergeDisjoint?: boolean;
  } = {},
): {
  readonly key: string;
  readonly ref: RefObject<T | null>;
  readonly value: string;
  readonly problem: string;
} {
  const scene = useBoundScene(editor);
  const board = useOptionalBoardContext();
  const presence = board?.editor === editor ? board.presence : undefined;
  const kind = "nodeId" in address ? "node" : "edge";
  const id = "nodeId" in address ? address.nodeId : address.edgeId;
  const partId = "partId" in address ? address.partId : undefined;
  const { field } = address;
  const key = JSON.stringify([kind, id, partId, field]);
  const object = sceneObject(scene, id, kind);
  const value = object?.texts[textKey(address)] ?? "";
  const writable = (options.writable ?? true) && object !== undefined;
  const { idleMs, mergeDisjoint } = options;
  const input = useRef<T>(null);
  const [problem, setProblem] = useState<{ readonly key: string; readonly message: string } | null>(
    null,
  );
  if (problem && problem.key !== key) setProblem(null);

  useLayoutEffect(() => {
    const element = input.current;
    if (!element) return;
    const at: TextAddress =
      kind === "edge"
        ? { edgeId: id, field }
        : {
            nodeId: id,
            field,
            ...(partId === undefined ? {} : { partId }),
          };
    if (!writable) return presence ? bindRemoteField(element, at, presence) : undefined;
    let active = true;
    const dispose = bindTextInput(
      element,
      editor.session.text(at),
      () => undefined,
      (reason) => {
        if (active) setProblem({ key, message: reason.message });
      },
      {
        autofocus: false,
        ...(presence ? { presence } : {}),
        retainFocus: true,
        conflict: mergeDisjoint ? "range" : "field",
        ...(idleMs === undefined ? {} : { idleMs }),
      },
    );
    return () => {
      active = false;
      dispose();
    };
  }, [editor, kind, id, partId, field, key, writable, idleMs, mergeDisjoint, presence]);
  useLayoutEffect(() => {
    if (!writable && input.current && input.current.value !== value) input.current.value = value;
  }, [value, writable]);
  return { key, ref: input, value, problem: problem?.key === key ? problem.message : "" };
}
