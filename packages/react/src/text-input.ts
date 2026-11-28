import type { Cleanup, Problem } from "@blanco/model";
import type { TextBinding } from "@blanco/session";

const IDLE_MS = 500;
interface Edit {
  readonly start: number;
  readonly end: number;
  readonly insert: string;
}
interface Draft extends Edit {
  readonly from: string;
  readonly to: string;
}
type Position = { readonly anchor: string } | { readonly inserted: number };

function difference(before: string, after: string): Edit {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = before.length;
  let nextEnd = after.length;
  while (end > start && nextEnd > start && before[end - 1] === after[nextEnd - 1]) {
    end--;
    nextEnd--;
  }
  return { start, end, insert: after.slice(start, nextEnd) };
}

/** [draft] One session binding per focused field, with a 500ms idle flush for plain typing. */
export function bindTextInput(
  input: HTMLTextAreaElement,
  binding: TextBinding,
  close: (restoreFocus: boolean) => void,
  report: (problem: Problem) => void,
  options: { readonly autofocus?: boolean } = {},
): Cleanup {
  let base = binding.read();
  let draft: Draft | null = null;
  let composing: Draft | null = null;
  let compositionTail: { raw: string; expected: string } | null = null;
  let inputRange: { start: number; end: number } | null = null;
  let blurDuringComposition = false;
  let writing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let caret: {
    start: Position;
    end: Position;
    direction: HTMLTextAreaElement["selectionDirection"];
  } | null = null;

  const anchored = (edit: Edit): Draft => ({
    ...edit,
    from: binding.anchorAt(edit.start),
    to: binding.anchorAt(edit.end),
  });
  const saveCaret = (): void => {
    if (composing) return;
    const position = (index: number): Position => {
      if (draft) {
        const insertedEnd = draft.start + draft.insert.length;
        if (index >= draft.start && index <= insertedEnd) return { inserted: index - draft.start };
        if (index > insertedEnd) index += draft.end - insertedEnd;
      }
      return { anchor: binding.anchorAt(Math.max(0, Math.min(base.length, index))) };
    };
    caret = {
      start: position(input.selectionStart),
      end: position(input.selectionEnd),
      direction: input.selectionDirection,
    };
  };
  const render = (
    value: string,
    start: number,
    end = start,
    direction = input.selectionDirection,
  ): void => {
    if (input.value !== value) input.value = value;
    if (
      input.selectionStart !== start ||
      input.selectionEnd !== end ||
      input.selectionDirection !== direction
    )
      input.setSelectionRange(start, end, direction);
  };
  const range = (edit: Draft): { start: number; end: number } | null => {
    const start = binding.indexOf(edit.from),
      end = binding.indexOf(edit.to);
    return start === null || end === null || start > end ? null : { start, end };
  };
  const conflict = (): void => {
    report({
      code: "CONFLICT",
      message: "The edited text range was removed",
      requestId: "canvas-text",
      retryable: false,
    });
  };
  const replace = (edit: Draft, fallbackCaret: number): void => {
    const live = range(edit);
    if (!live) {
      conflict();
    } else {
      writing = true;
      try {
        const result = binding.replace(edit.from, edit.to, edit.insert);
        if (!result.ok) report(result.problem);
        else
          void result.value.settled.then((settled) => {
            if (!settled.ok) report(settled.problem);
          });
      } finally {
        writing = false;
      }
    }
    base = binding.read();
    const at = Math.min(base.length, live ? live.start + edit.insert.length : fallbackCaret);
    render(base, at);
    saveCaret();
  };
  const flush = (): void => {
    clearTimeout(timer);
    if (composing || !draft) return;
    const edit = draft;
    draft = null;
    // Preserve the selection for a normal idle commit that leaves the displayed text unchanged.
    const selection = {
      start: input.selectionStart,
      end: input.selectionEnd,
      direction: input.selectionDirection,
    };
    const previous = input.value;
    replace(edit, selection.start);
    if (base === previous) {
      render(base, selection.start, selection.end, selection.direction);
      saveCaret();
    }
  };
  const onBeforeInput = (): void => {
    if (!composing) inputRange = { start: input.selectionStart, end: input.selectionEnd };
  };
  const onInput = (event: Event): void => {
    if (composing) return;
    const preferred = inputRange;
    inputRange = null;
    const tail = compositionTail;
    compositionTail = null;
    const type = (event as InputEvent).inputType;
    if (
      tail &&
      (type === "insertCompositionText" ||
        type === "insertFromComposition" ||
        type === "deleteCompositionText" ||
        type === "deleteByComposition") &&
      (input.value === tail.raw || input.value === tail.expected)
    ) {
      const start = caret?.start;
      const end = caret?.end;
      const restore = (position: Position | undefined, fallback: number): number =>
        position && "anchor" in position
          ? (binding.indexOf(position.anchor) ?? fallback)
          : fallback;
      render(
        base,
        restore(start, input.selectionStart),
        restore(end, input.selectionEnd),
        caret?.direction,
      );
      return;
    }
    clearTimeout(timer);
    if (input.value === base) draft = null;
    else {
      const previous = draft
        ? base.slice(0, draft.start) + draft.insert + base.slice(draft.end)
        : base;
      // Beforeinput identifies where an insert happened even when repeated characters make the
      // resulting string ambiguous. For changes outside the selection, use the DOM difference.
      const prefix = preferred ? previous.slice(0, preferred.start) : "";
      const suffix = preferred ? previous.slice(preferred.end) : "";
      const hasPreferred =
        preferred &&
        input.value.length >= prefix.length + suffix.length &&
        input.value.startsWith(prefix) &&
        input.value.endsWith(suffix);
      const edit = hasPreferred
        ? {
            ...preferred,
            insert: input.value.slice(prefix.length, input.value.length - suffix.length),
          }
        : difference(previous, input.value);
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
    saveCaret();
    if (draft) timer = setTimeout(flush, IDLE_MS);
  };
  const onStart = (): void => {
    if (composing) return;
    flush();
    compositionTail = null;
    inputRange = null;
    composing = anchored({ start: input.selectionStart, end: input.selectionEnd, insert: "" });
  };
  const onEnd = (event: CompositionEvent): void => {
    const selected = composing;
    if (!selected) return;
    composing = null;
    // Use the confirmed candidate and the selection captured before the native mutations.
    // A trailing browser input may still contain the pre-merge document.
    compositionTail = {
      raw: input.value,
      expected: base.slice(0, selected.start) + event.data + base.slice(selected.end),
    };
    if (event.data) {
      replace({ ...selected, insert: event.data }, input.selectionStart);
    } else {
      base = binding.read();
      const live = range(selected);
      render(base, live?.start ?? Math.min(input.selectionStart, base.length), live?.end);
      saveCaret();
    }
    if (blurDuringComposition) close(false);
  };
  const onBlur = (): void => {
    if (composing) blurDuringComposition = true;
    else {
      flush();
      close(false);
    }
  };
  const onKey = (event: KeyboardEvent): void => {
    if (composing || event.isComposing || event.key === "Process") return;
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      event.stopPropagation();
      flush();
      close(true);
    }
  };
  const unsubscribe = binding.subscribe((text) => {
    if (writing || composing) return;
    inputRange = null;
    const live = draft ? range(draft) : null;
    const pending = live && draft ? { ...draft, ...live } : null;
    const resolve = (position: Position | undefined, fallback: number): number => {
      if (!position) return fallback;
      if ("inserted" in position) return pending ? pending.start + position.inserted : fallback;
      const index = binding.indexOf(position.anchor);
      if (index === null) return fallback;
      return pending && index >= pending.end
        ? index + pending.insert.length - (pending.end - pending.start)
        : index;
    };
    const start = resolve(caret?.start, input.selectionStart);
    const end = resolve(caret?.end, input.selectionEnd);
    if (draft && !pending) {
      clearTimeout(timer);
      conflict();
    }
    draft = pending;
    base = text;
    const value = pending
      ? text.slice(0, pending.start) + pending.insert + text.slice(pending.end)
      : text;
    render(value, Math.min(start, value.length), Math.min(end, value.length), caret?.direction);
    saveCaret();
  });

  input.value = base;
  if (options.autofocus ?? true) {
    input.focus({ preventScroll: true });
    input.setSelectionRange(base.length, base.length);
  }
  saveCaret();
  input.addEventListener("beforeinput", onBeforeInput);
  input.addEventListener("input", onInput);
  input.addEventListener("compositionstart", onStart);
  input.addEventListener("compositionend", onEnd);
  input.addEventListener("blur", onBlur);
  input.addEventListener("keydown", onKey);
  for (const event of ["select", "keyup", "pointerup"]) input.addEventListener(event, saveCaret);
  return () => {
    clearTimeout(timer);
    unsubscribe();
    binding.release();
    input.removeEventListener("beforeinput", onBeforeInput);
    input.removeEventListener("input", onInput);
    input.removeEventListener("compositionstart", onStart);
    input.removeEventListener("compositionend", onEnd);
    input.removeEventListener("blur", onBlur);
    input.removeEventListener("keydown", onKey);
    for (const event of ["select", "keyup", "pointerup"])
      input.removeEventListener(event, saveCaret);
  };
}
