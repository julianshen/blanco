import { useEffect, useRef, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Id } from "@blanco/model";
import { canEdit } from "./kanban-data";

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly insert: string;
  readonly from: string;
  readonly to: string;
}

function changeRange(before: string, after: string) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = before.length,
    tail = after.length;
  while (end > start && tail > start && before[end - 1] === after[tail - 1]) {
    end--;
    tail--;
  }
  return { start, end, insert: after.slice(start, tail) };
}

/** [draft] Anchored input for the inspector until the host exposes its editable text control. */
export function CardText({
  editor,
  cardId,
  field,
  label,
  value,
  writable,
  report,
}: {
  readonly editor: Editor;
  readonly cardId: Id;
  readonly field: "title" | "acceptance";
  readonly label: string;
  readonly value: string;
  readonly writable: boolean;
  readonly report: (message: string) => void;
}): ReactNode {
  const control = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const notify = useRef(report);
  useEffect(() => {
    notify.current = report;
  }, [report]);
  useEffect(() => {
    if (!writable && control.current) control.current.value = value;
  }, [value, writable]);
  useEffect(() => {
    const input = control.current;
    if (!input || !writable) return;
    const binding = editor.session.text({ nodeId: cardId, field });
    let base = binding.read();
    input.value = base;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let draft: Edit | null = null;
    let composition: Edit | null = null;
    let tail: { readonly interim: string; readonly expected: string } | undefined;
    let nativeRange: { start: number; end: number } | undefined;
    let writing = false;
    let active = true;
    let caret: { from: string; to: string } | undefined;
    const rememberCaret = (): void => {
      if (draft || composition || input.selectionStart === null || input.selectionEnd === null)
        return;
      caret = {
        from: binding.anchorAt(Math.min(input.selectionStart, base.length)),
        to: binding.anchorAt(Math.min(input.selectionEnd, base.length)),
      };
    };
    const anchored = (edit: Omit<Edit, "from" | "to">): Edit => ({
      ...edit,
      from: binding.anchorAt(edit.start),
      to: binding.anchorAt(edit.end),
    });
    const render = (text: string, start: number, end = start): void => {
      if (input.value !== text) input.value = text;
      input.setSelectionRange(Math.max(0, start), Math.max(0, end));
    };
    const write = (edit: Edit): void => {
      const start = binding.indexOf(edit.from);
      const end = binding.indexOf(edit.to);
      if (start === null || end === null || start > end) {
        notify.current("The edited text range was removed");
      } else if (canEdit(editor, cardId)) {
        writing = true;
        try {
          const result = binding.replace(edit.from, edit.to, edit.insert);
          if (!result.ok) notify.current(result.problem.message);
          else
            void result.value.settled.then((settled) => {
              if (!settled.ok && active) notify.current(settled.problem.message);
            });
        } finally {
          writing = false;
        }
      }
      base = binding.read();
      render(base, Math.min(base.length, (start ?? 0) + edit.insert.length));
      rememberCaret();
    };
    const flush = (): void => {
      clearTimeout(timer);
      if (!draft || composition) return;
      const edit = draft;
      draft = null;
      const previous = input.value;
      const start = input.selectionStart ?? 0,
        end = input.selectionEnd ?? start;
      write(edit);
      if (previous === base) {
        render(base, start, end);
        rememberCaret();
      }
    };
    const onBeforeInput = (): void => {
      if (input.selectionStart !== null && input.selectionEnd !== null && !composition) {
        nativeRange = { start: input.selectionStart, end: input.selectionEnd };
      }
    };
    const onInput = (event: Event): void => {
      if (composition) return;
      const preferred = nativeRange;
      nativeRange = undefined;
      const replay = tail;
      tail = undefined;
      if (
        replay &&
        (input.value === replay.interim || input.value === replay.expected) &&
        event instanceof InputEvent &&
        (event.inputType === "insertCompositionText" || event.inputType === "insertFromComposition")
      ) {
        render(base, caret ? (binding.indexOf(caret.from) ?? base.length) : base.length);
        return;
      }
      clearTimeout(timer);
      if (input.value === base) draft = null;
      else {
        const prior = draft
          ? base.slice(0, draft.start) + draft.insert + base.slice(draft.end)
          : base;
        const prefix = preferred ? prior.slice(0, preferred.start) : "";
        const suffix = preferred ? prior.slice(preferred.end) : "";
        const edit =
          preferred &&
          input.value.length >= prefix.length + suffix.length &&
          input.value.startsWith(prefix) &&
          input.value.endsWith(suffix)
            ? {
                ...preferred,
                insert: input.value.slice(prefix.length, input.value.length - suffix.length),
              }
            : changeRange(prior, input.value);
        if (draft) {
          const start = Math.min(draft.start, edit.start);
          const end = Math.max(draft.end, edit.end + draft.end - draft.start - draft.insert.length);
          draft = anchored({
            start,
            end,
            insert: input.value.slice(start, input.value.length - (base.length - end)),
          });
        } else draft = anchored(edit);
      }
      rememberCaret();
      if (draft) timer = setTimeout(flush, 500);
    };
    const startComposition = (): void => {
      if (composition) return;
      flush();
      nativeRange = undefined;
      tail = undefined;
      const start = input.selectionStart ?? base.length;
      composition = anchored({ start, end: input.selectionEnd ?? start, insert: "" });
    };
    const endComposition = (event: Event): void => {
      if (!(event instanceof CompositionEvent)) return;
      const edit = composition;
      composition = null;
      if (!edit) return;
      tail = {
        interim: input.value,
        expected: base.slice(0, edit.start) + event.data + base.slice(edit.end),
      };
      if (event.data) write({ ...edit, insert: event.data });
      else {
        base = binding.read();
        render(
          base,
          binding.indexOf(edit.from) ?? base.length,
          binding.indexOf(edit.to) ?? base.length,
        );
        rememberCaret();
      }
    };
    const unsubscribe = binding.subscribe((text) => {
      if (writing || composition) return;
      nativeRange = undefined;
      const caretStart = caret ? binding.indexOf(caret.from) : null;
      const caretEnd = caret ? binding.indexOf(caret.to) : null;
      const selectionStart = input.selectionStart ?? 0;
      const selectionEnd = input.selectionEnd ?? selectionStart;
      if (draft) {
        const edit = draft;
        const start = binding.indexOf(edit.from),
          end = binding.indexOf(edit.to);
        if (start !== null && end !== null) {
          const shift = start - edit.start;
          draft = { ...edit, start, end };
          base = text;
          render(
            text.slice(0, start) + edit.insert + text.slice(end),
            selectionStart + shift,
            selectionEnd + shift,
          );
          return;
        }
        draft = null;
        clearTimeout(timer);
        notify.current("The edited text range was removed");
      }
      base = text;
      render(base, caretStart ?? selectionStart, caretEnd ?? selectionEnd);
      rememberCaret();
    });
    input.addEventListener("beforeinput", onBeforeInput);
    input.addEventListener("input", onInput);
    input.addEventListener("blur", flush);
    input.addEventListener("compositionstart", startComposition);
    input.addEventListener("compositionend", endComposition);
    input.addEventListener("select", rememberCaret);
    input.addEventListener("focus", rememberCaret);
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      binding.release();
      input.removeEventListener("beforeinput", onBeforeInput);
      input.removeEventListener("input", onInput);
      input.removeEventListener("blur", flush);
      input.removeEventListener("compositionstart", startComposition);
      input.removeEventListener("compositionend", endComposition);
      input.removeEventListener("select", rememberCaret);
      input.removeEventListener("focus", rememberCaret);
    };
  }, [editor, cardId, field, writable]);

  return (
    <label>
      {label}
      {field === "title" ? (
        <input
          ref={(input) => {
            control.current = input;
          }}
          readOnly={!writable}
          defaultValue={value}
        />
      ) : (
        <textarea
          ref={(input) => {
            control.current = input;
          }}
          readOnly={!writable}
          defaultValue={value}
        />
      )}
    </label>
  );
}
