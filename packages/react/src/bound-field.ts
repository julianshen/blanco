import { useLayoutEffect, useRef, useState, type ChangeEvent, type CompositionEvent } from "react";
import type { Editor } from "@blanco/editor";
import type { Id, JsonValue } from "@blanco/model";
import { revision, sceneObject, useBoundScene } from "./bound-scene";

interface FieldAddress {
  readonly target: "node" | "edge";
  readonly id: Id;
  readonly path: readonly string[];
}

interface BoundField {
  readonly key: string;
  readonly problem: string;
  readonly input: {
    readonly value: string;
    readonly "data-blanco-pending-text": boolean;
    readonly readOnly: boolean;
    onChange(event: ChangeEvent<HTMLInputElement>): void;
    onCompositionStart(event: CompositionEvent<HTMLInputElement>): void;
    onCompositionEnd(event: CompositionEvent<HTMLInputElement>): void;
    onBlur(): void;
  };
}

function fieldValue(props: JsonValue, path: readonly string[]): JsonValue | undefined {
  let current: JsonValue | undefined = props;
  for (const segment of path) {
    if (
      !current ||
      typeof current !== "object" ||
      Array.isArray(current) ||
      !Object.hasOwn(current, segment)
    )
      return undefined;
    current = (current as Readonly<Record<string, JsonValue>>)[segment];
  }
  return current;
}

function formatScalar(value: JsonValue | undefined): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

/** [draft] Bind a writable property. Textual drafts compare the value at the first edit on blur. */
export function useBoundField(
  editor: Pick<Editor, "session" | "execute">,
  address: FieldAddress,
  options: {
    readonly writable?: boolean;
    readonly format?: (value: JsonValue | undefined) => string;
    readonly parse?: (input: string) => JsonValue | undefined;
  } = {},
): BoundField {
  const scene = useBoundScene(editor);
  const { target, id, path } = address;
  const key = JSON.stringify([target, id, path]);
  const object = sceneObject(scene, id, target);
  const raw = object ? fieldValue(object.props, path) : undefined;
  const value = (options.format ?? formatScalar)(raw);
  const enabled = (options.writable ?? true) && object !== undefined;
  interface Edit {
    readonly key: string;
    readonly session: Editor["session"];
    readonly base: string | undefined;
    readonly epoch: number;
    readonly text: string;
    readonly original: string;
    readonly composing: boolean;
    readonly blurred?: boolean;
  }
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<{ readonly key: string; readonly message: string } | null>(
    null,
  );
  const draft = edit?.key === key && edit.session === editor.session ? edit : null;
  if (edit && !draft) setEdit(null);
  if (error && error.key !== key) setError(null);

  const scope = useRef<object | null>(null);
  useLayoutEffect(() => {
    scope.current = {};
    return () => {
      scope.current = null;
    };
  }, [editor.session, key]);

  const save = (next: JsonValue, expected: string | undefined, epoch: number): boolean => {
    if (options.writable === false) return false;
    const snapshot = editor.session.snapshot();
    const live = sceneObject(snapshot.scene, id, target);
    const fail = (message: string): false => {
      setError({ key, message });
      return false;
    };
    if (!live) return fail("The edited object no longer exists.");
    const current = revision(fieldValue(live.props, path));
    if (current !== expected || snapshot.epoch !== epoch) {
      return fail(
        "The field changed while you were editing. Review the current value and try again.",
      );
    }
    if (revision(next) === current) return true;
    const origin = scope.current;
    const result = editor.execute(
      "core.field.set",
      { target, id, path: [...path], value: next },
      "toolbar",
    );
    if (!result.ok) return fail(result.problem.message);
    setError(null);
    void result.value.receipt?.settled.then((settled) => {
      if (!settled.ok && origin !== null && scope.current === origin) {
        setError({ key, message: settled.problem.message });
      }
    });
    return true;
  };
  const commit = (editing: Edit, text: string): void => {
    setEdit(null);
    if (text === editing.original) return;
    const next = options.parse ? options.parse(text) : text;
    if (next === undefined) {
      setError({ key, message: "Enter a valid value." });
      return;
    }
    save(next, editing.base, editing.epoch);
  };
  const stage = (text: string, composing: boolean): void => {
    if (!enabled) return;
    setError(null);
    setEdit({
      ...(draft ?? {
        key,
        session: editor.session,
        base: revision(raw),
        original: value,
        epoch: editor.session.snapshot().epoch,
      }),
      text,
      composing,
    });
  };
  return {
    key,
    problem: error?.key === key ? error.message : "",
    input: {
      value: draft?.text ?? value,
      "data-blanco-pending-text": !!draft && (draft.composing || draft.text !== value),
      readOnly: !enabled,
      onChange(event: ChangeEvent<HTMLInputElement>) {
        stage(event.currentTarget.value, draft?.composing ?? false);
      },
      onCompositionStart(event: CompositionEvent<HTMLInputElement>) {
        stage(event.currentTarget.value, true);
      },
      onCompositionEnd(event: CompositionEvent<HTMLInputElement>) {
        if (!draft?.composing) return;
        if (draft.blurred) commit(draft, event.currentTarget.value);
        else stage(event.currentTarget.value, false);
      },
      onBlur() {
        if (!draft) return;
        if (draft.composing) setEdit({ ...draft, blurred: true });
        else commit(draft, draft.text);
      },
    },
  };
}
