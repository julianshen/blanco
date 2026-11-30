import { parseTextKey, sha256Utf8, textKey } from "@blanco/model";
import type { Cleanup, Op, Result, Scene, TextAddress } from "@blanco/model";
import type { ChangeSource, Draft, Receipt, Session, TextBinding } from "@blanco/session";
import { copy, err, failure, Listeners } from "./values";
import { fieldKey, TextFields } from "./text-engine";

function ownerId(at: TextAddress): string {
  return "nodeId" in at ? at.nodeId : at.edgeId;
}

export function readText(scene: Scene, at: TextAddress): string | undefined {
  const record = ("nodeId" in at ? scene.nodes : scene.edges).find(({ id }) => id === ownerId(at));
  if (!record) return undefined;
  const key = textKey(at);
  return Object.hasOwn(record.texts, key) ? record.texts[key] : "";
}

export function writtenTexts(ops: readonly Op[], before: Scene, after: Scene): Draft["texts"] {
  return capturedTexts(ops, new Set(before.edges.map(({ id }) => id)), (at) => readText(after, at));
}

/** Recovers submitted text from the journal's field snapshots and literal operations. */
export function journalTexts(ops: readonly Op[], inverse: readonly Op[]): Draft["texts"] {
  const added = new Set(inverse.flatMap((op) => (op.op === "edge.remove" ? [op.id] : [])));
  const existing = new Set(
    ops.flatMap((op) => (op.op === "edge.put" && !added.has(op.id) ? [op.id] : [])),
  );
  const edits = TextFields.fromCheckpoint(ops.filter((op) => op.op === "text.edit"));
  return capturedTexts(
    ops,
    existing,
    () => undefined,
    (at) => edits.text(at),
  );
}

function capturedTexts(
  ops: readonly Op[],
  edgeIds: Set<string>,
  read: (at: TextAddress) => string | undefined,
  edited?: (at: TextAddress) => string | undefined,
): Draft["texts"] {
  const fields = new Map<string, Draft["texts"][number]>();
  const remember = (at: TextAddress, submitted?: string): void => {
    const text = read(at) ?? submitted;
    if (text !== undefined) fields.set(fieldKey(at), { at, text });
  };
  for (const op of ops) {
    if (op.op === "text.replaceIf") remember(op.at, op.text);
    if (op.op === "text.edit") remember(op.at, edited?.(op.at));
    if (op.op === "node.add") {
      for (const [key, text] of Object.entries(op.node.texts)) {
        remember(parseTextKey(op.node.id, key, "node"), text);
      }
    }
    if (op.op === "edge.remove") edgeIds.delete(op.id);
    if (op.op === "edge.put" && !edgeIds.has(op.id)) {
      edgeIds.add(op.id);
      for (const [key, text] of Object.entries(op.texts ?? {})) {
        remember(parseTextKey(op.id, key, "edge"), text);
      }
    }
  }
  return copy([...fields.values()]);
}

/** Host-side relative anchors and engine replacement for `richTextMerge`. */
export interface TextMergePort {
  anchorAt(index: number): string;
  indexOf(anchor: string): number | null;
  replace(from: number, to: number, text: string): Result<Receipt>;
}

export function bindText(
  session: Session,
  address: TextAddress,
  bindingId: string,
  epoch: () => number,
  track: (release: Cleanup) => Cleanup,
  closed: boolean,
  merge?: TextMergePort,
): TextBinding {
  const at = copy(address);
  const anchors = new Map<string, number>();
  const listeners = new Listeners<{ text: string; source: ChangeSource }>();
  let prior = readText(session.snapshot().scene, at);
  const bindingEpoch = epoch();
  let next = 0;
  let active = !closed;
  const unsubscribe = closed
    ? () => undefined
    : session.subscribe(({ snapshot, source }) => {
        const value = readText(snapshot.scene, at);
        if (epoch() !== bindingEpoch || value === undefined) anchors.clear();
        if (prior === value) return;
        if (prior !== undefined && value !== undefined) {
          let start = 0,
            end = prior.length,
            newEnd = value.length;
          while (start < end && start < newEnd && prior[start] === value[start]) start++;
          while (end > start && newEnd > start && prior[end - 1] === value[newEnd - 1]) {
            end--;
            newEnd--;
          }
          for (const [anchor, index] of anchors) {
            if (index > start && index < end) anchors.delete(anchor);
            else if (index >= end) anchors.set(anchor, index + newEnd - end);
          }
        }
        prior = value;
        listeners.emit({ text: value ?? "", source });
      });
  const release = (): void => {
    active = false;
    anchors.clear();
    listeners.clear();
    unsubscribe();
    untrack();
  };
  const untrack = closed ? () => undefined : track(release);
  const read = (): string => readText(session.snapshot().scene, at) ?? "";
  const mergeAnchor = (anchor: string): string | undefined =>
    anchor.startsWith(`${bindingId}:`) ? anchor.slice(bindingId.length + 1) : undefined;
  const indexOf = (anchor: string): number | null => {
    if (epoch() !== bindingEpoch || readText(session.snapshot().scene, at) === undefined)
      return null;
    if (merge) {
      const encoded = mergeAnchor(anchor);
      return encoded === undefined ? null : merge.indexOf(encoded);
    }
    return anchors.get(anchor) ?? null;
  };
  return {
    at,
    read,
    anchorAt(index) {
      if (
        active &&
        epoch() === bindingEpoch &&
        Number.isInteger(index) &&
        index >= 0 &&
        index <= read().length
      ) {
        if (merge) return `${bindingId}:${merge.anchorAt(index)}`;
        const anchor = `${bindingId}:${String(next++)}`;
        anchors.set(anchor, index);
        return anchor;
      }
      return `${bindingId}:invalid:${String(next++)}`;
    },
    indexOf,
    replace(fromAnchor, toAnchor, text) {
      if (!active) return err(failure("UNAVAILABLE", bindingId, "The text binding was released"));
      if (epoch() !== bindingEpoch)
        return err(failure("STALE_EPOCH", bindingId, "The board was restored"));
      const current = readText(session.snapshot().scene, at);
      if (current === undefined)
        return err(failure("DELETED", bindingId, "The text object is gone"));
      const from = indexOf(fromAnchor),
        to = indexOf(toAnchor);
      if (from === null || to === null || from > to)
        return err(failure("CONFLICT", bindingId, "The text range is no longer available"));
      if (merge) return merge.replace(from, to, text);
      return session.submit([
        {
          op: "text.replaceIf",
          at,
          expectedHash: sha256Utf8(current),
          text: current.slice(0, from) + text + current.slice(to),
        },
      ]);
    },
    subscribe(listener) {
      return active
        ? listeners.add(({ text, source }) => {
            listener(text, source);
          })
        : () => undefined;
    },
    release,
  };
}
