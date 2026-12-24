import type { Cleanup, Problem } from "@blanco/model";
import type { TextBinding } from "@blanco/session";
import type { TextPresence, ViewPresence } from "./presence";
import { bindRemoteField } from "./remote-field";

const IDLE_MS = 500;
interface Edit {
  readonly start: number;
  readonly end: number;
  readonly insert: string;
}
interface Draft extends Edit {
  readonly from: string;
  readonly to: string;
  readonly original: string;
  readonly baseline: string;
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
  input: HTMLTextAreaElement | HTMLInputElement,
  binding: TextBinding,
  close: (restoreFocus: boolean) => void,
  report: (problem: Problem) => void,
  options: {
    readonly autofocus?: boolean;
    readonly idleMs?: number;
    readonly conflict?: "field" | "range";
    readonly retainFocus?: boolean;
    readonly presence?: ViewPresence;
    readonly decoratePresence?: boolean;
    readonly isDeleted?: () => boolean;
    /** Select the whole value when focus opens, for replacing a default label. */
    readonly selectAll?: boolean;
    /** Plain Enter commits the field (no newline); a trailing newline is stripped. [N13] */
    readonly enterCommits?: boolean;
    readonly nextSticky?: () => void;
  } = {},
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

  const presence = options.presence;
  const reportText = presence?.textReporter();
  const removeMarker =
    presence && options.decoratePresence !== false
      ? bindRemoteField(input, binding.at, presence)
      : undefined;
  let lastText: TextPresence;
  const clearPresence = (): void => {
    lastText = undefined;
    reportText?.(undefined);
  };
  const sendCaret = (): void => {
    if (!reportText || !caret || input.ownerDocument.activeElement !== input) return;
    const anchorFor = (position: Position): string | undefined =>
      "anchor" in position ? position.anchor : draft?.from;
    const from = anchorFor(caret.start),
      to = anchorFor(caret.end);
    if (from === undefined || to === undefined) return;
    const anchor = caret.direction === "backward" ? to : from;
    const other = caret.direction === "backward" ? from : to;
    const head = binding.indexOf(anchor) === binding.indexOf(other) ? undefined : other;
    if (
      lastText &&
      binding.indexOf(lastText.anchor) !== null &&
      binding.indexOf(lastText.anchor) === binding.indexOf(anchor) &&
      (lastText.head === undefined
        ? head === undefined
        : head !== undefined && binding.indexOf(lastText.head) === binding.indexOf(head))
    )
      return;
    lastText = { at: binding.at, anchor, ...(head === undefined ? {} : { head }) };
    reportText(lastText);
  };

  const selectionStart = (): number => input.selectionStart ?? input.value.length;
  const selectionEnd = (): number => input.selectionEnd ?? selectionStart();
  const selectionDirection = (): HTMLTextAreaElement["selectionDirection"] =>
    input.selectionDirection ?? "none";

  const anchored = (edit: Edit): Draft => ({
    ...edit,
    from: binding.anchorAt(edit.start),
    to: binding.anchorAt(edit.end),
    original: base.slice(edit.start, edit.end),
    baseline: base,
  });
  const saveCaret = (): void => {
    const pending = String(draft !== null || composing !== null);
    if (input.dataset["blancoPendingText"] !== pending)
      input.dataset["blancoPendingText"] = pending;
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
      start: position(selectionStart()),
      end: position(selectionEnd()),
      direction: selectionDirection(),
    };
    sendCaret();
  };
  const render = (
    value: string,
    start: number,
    end = start,
    direction = selectionDirection(),
  ): void => {
    if (input.value !== value) input.value = value;
    if (selectionStart() !== start || selectionEnd() !== end || selectionDirection() !== direction)
      input.setSelectionRange(start, end, direction);
  };
  const range = (edit: Draft): { start: number; end: number } | null => {
    const start = binding.indexOf(edit.from),
      end = binding.indexOf(edit.to);
    return start === null || end === null || start > end ? null : { start, end };
  };
  const conflict = (message = "The edited text range was removed"): void => {
    report({
      code: "CONFLICT",
      message,
      requestId: "canvas-text",
      retryable: false,
    });
  };
  const replace = (edit: Draft, fallbackCaret: number): void => {
    const live = range(edit);
    if (!live) {
      conflict();
    } else if (
      (options.conflict === "field" && binding.read() !== edit.baseline) ||
      (options.conflict === "range" && binding.read().slice(live.start, live.end) !== edit.original)
    ) {
      conflict("The text changed while you were editing. Review the current value and try again.");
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
    if (options.isDeleted?.() || composing || !draft) return;
    const edit = draft;
    draft = null;
    // Preserve the selection for a normal idle commit that leaves the displayed text unchanged.
    const selection = {
      start: selectionStart(),
      end: selectionEnd(),
      direction: selectionDirection(),
    };
    const previous = input.value;
    replace(edit, selection.start);
    if (base === previous) {
      render(base, selection.start, selection.end, selection.direction);
      saveCaret();
    }
  };
  const onBeforeInput = (): void => {
    if (!composing) inputRange = { start: selectionStart(), end: selectionEnd() };
  };
  const onInput = (event: Event): void => {
    if (options.isDeleted?.() || composing) return;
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
        restore(start, selectionStart()),
        restore(end, selectionEnd()),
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
    if (draft) {
      const delay = options.idleMs ?? IDLE_MS;
      if (delay === 0) flush();
      else timer = setTimeout(flush, delay);
    }
  };
  const onStart = (): void => {
    if (composing) return;
    flush();
    compositionTail = null;
    inputRange = null;
    saveCaret();
    composing = anchored({ start: selectionStart(), end: selectionEnd(), insert: "" });
  };
  const onEnd = (event: Event): void => {
    if (options.isDeleted?.() || !(event instanceof CompositionEvent)) return;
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
      replace({ ...selected, insert: event.data }, selectionStart());
    } else {
      base = binding.read();
      const live = range(selected);
      render(base, live?.start ?? Math.min(selectionStart(), base.length), live?.end);
      saveCaret();
    }
    if (blurDuringComposition) close(false);
  };
  const onBlur = (): void => {
    clearPresence();
    if (options.isDeleted?.()) return;
    if (composing) blurDuringComposition = true;
    else {
      flush();
      close(false);
    }
  };
  const onKey = (event: Event): void => {
    if (!(event instanceof KeyboardEvent)) return;
    if (options.retainFocus || composing || event.isComposing || event.key === "Process") return;
    if (
      options.enterCommits === true &&
      event.key === "Enter" &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      // Single-line fields commit: a trailing newline from an earlier Enter never lands. [N13]
      event.preventDefault();
      event.stopPropagation();
      if (input.value.endsWith("\n")) {
        input.value = input.value.slice(0, -1);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      flush();
      close(true);
      return;
    }
    if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      event.stopPropagation();
      flush();
      if (event.key === "Enter" && options.nextSticky && !options.isDeleted?.())
        options.nextSticky();
      else close(true);
    }
  };
  const unsubscribe = binding.subscribe((text) => {
    if (options.isDeleted?.() || writing || composing || (draft && options.conflict === "field"))
      return;
    if (draft && options.conflict === "range") {
      const live = range(draft);
      if (!live || text.slice(live.start, live.end) !== draft.original) {
        clearTimeout(timer);
        draft = null;
        conflict(
          "The text changed while you were editing. Review the current value and try again.",
        );
      }
    }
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
    const start = resolve(caret?.start, selectionStart());
    const end = resolve(caret?.end, selectionEnd());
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
    input.setSelectionRange(options.selectAll === true ? 0 : base.length, base.length);
  }
  saveCaret();
  input.addEventListener("beforeinput", onBeforeInput);
  input.addEventListener("input", onInput);
  input.addEventListener("compositionstart", onStart);
  input.addEventListener("compositionend", onEnd);
  input.addEventListener("blur", onBlur);
  input.addEventListener("focus", saveCaret);
  input.addEventListener("keydown", onKey);
  for (const event of ["select", "keyup", "pointerup"]) input.addEventListener(event, saveCaret);
  return () => {
    clearTimeout(timer);
    delete input.dataset["blancoPendingText"];
    unsubscribe();
    removeMarker?.();
    clearPresence();
    binding.release();
    input.removeEventListener("beforeinput", onBeforeInput);
    input.removeEventListener("input", onInput);
    input.removeEventListener("compositionstart", onStart);
    input.removeEventListener("compositionend", onEnd);
    input.removeEventListener("blur", onBlur);
    input.removeEventListener("focus", saveCaret);
    input.removeEventListener("keydown", onKey);
    for (const event of ["select", "keyup", "pointerup"])
      input.removeEventListener(event, saveCaret);
  };
}
