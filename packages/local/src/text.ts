import { sha256Utf8, textKey } from "@blanco/model";
import type { Op, Result, Scene, TextAddress } from "@blanco/model";
import type { ChangeSource, Receipt, TextBinding } from "@blanco/session";
import { problem } from "./json";

export interface TextRange {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  readonly inserted: number;
}
function keyOf(at: TextAddress): string {
  return JSON.stringify([
    "nodeId" in at ? "node" : "edge",
    "nodeId" in at ? at.nodeId : at.edgeId,
    textKey(at),
  ]);
}
function read(scene: Scene, at: TextAddress): string | undefined {
  const object =
    "nodeId" in at
      ? scene.nodes.find((n) => n.id === at.nodeId)
      : scene.edges.find((e) => e.id === at.edgeId);
  return object ? (object.texts[textKey(at)] ?? "") : undefined;
}
/** Session-local anchors, with boundary affinity to the replacement's outer boundaries.
 * [draft] Interior anchors invalidate; insertion anchors shift right. Raw whole-field changes
 * use the minimal common-prefix/suffix replacement. Invalidated anchors do not resurrect.
 */
export function createTextBindings(
  snapshot: () => Scene,
  submit: (ops: readonly Op[], range: TextRange, undoGroup: string) => Result<Receipt>,
): {
  bind(at: TextAddress): TextBinding;
  update(before: Scene, after: Scene, source: ChangeSource, range?: TextRange): void;
  close(): void;
} {
  let next = 0,
    nextBinding = 0,
    closed = false;
  const anchors = new Map<string, { key: string; index: number | null }>();
  const fields = new Map<
    string,
    { at: TextAddress; listeners: Set<(text: string, source: ChangeSource) => void> }
  >();
  return {
    bind: (at) => {
      const key = keyOf(at);
      const undoGroup = `text:${String(++nextBinding)}`;
      let field = fields.get(key);
      if (!field) {
        field = { at, listeners: new Set() };
        fields.set(key, field);
      }
      const listeners = field.listeners;
      const ownListeners = new Set<(text: string, source: ChangeSource) => void>();
      const ownAnchors = new Set<string>();
      let released = false;
      const indexOf = (anchor: string): number | null => {
        if (released || closed) return null;
        const position = anchors.get(anchor);
        return position?.key === key ? position.index : null;
      };
      return {
        at,
        read: () => read(snapshot(), at) ?? "",
        anchorAt: (index) => {
          const text = read(snapshot(), at) ?? "";
          if (released || closed || !Number.isInteger(index) || index < 0 || index > text.length)
            throw new RangeError("Invalid text anchor");
          const id = `anchor:${String(++next)}`;
          anchors.set(id, { key, index });
          ownAnchors.add(id);
          return id;
        },
        indexOf,
        replace: (fromAnchor, toAnchor, text) => {
          const from = indexOf(fromAnchor),
            to = indexOf(toAnchor);
          if (released || closed) return problem("UNAVAILABLE", "text", "Binding is released");
          if (from === null || to === null || from > to)
            return problem("CONFLICT", "text", "Text anchors no longer identify a range");
          const current = read(snapshot(), at) ?? "";
          return submit(
            [
              {
                op: "text.replaceIf",
                at,
                expectedHash: sha256Utf8(current),
                text: current.slice(0, from) + text + current.slice(to),
              },
            ],
            { key, from, to, inserted: text.length },
            undoGroup,
          );
        },
        subscribe: (listener) => {
          const wrapped = (text: string, source: ChangeSource): void => {
            listener(text, source);
          };
          if (!released && !closed) {
            listeners.add(wrapped);
            ownListeners.add(wrapped);
          }
          return () => {
            listeners.delete(wrapped);
            ownListeners.delete(wrapped);
          };
        },
        release: () => {
          released = true;
          for (const listener of ownListeners) listeners.delete(listener);
          ownListeners.clear();
          for (const id of ownAnchors) anchors.delete(id);
          ownAnchors.clear();
        },
      };
    },
    update: (before, after, source, hint) => {
      for (const [key, field] of fields) {
        const old = read(before, field.at),
          next = read(after, field.at);
        if (old === next) continue;
        let from = 0,
          to = (old ?? "").length,
          inserted = (next ?? "").length;
        if (hint?.key === key) ({ from, to, inserted } = hint);
        else if (old !== undefined && next !== undefined) {
          while (from < old.length && from < next.length && old[from] === next[from]) from++;
          let end = next.length;
          while (to > from && end > from && old[to - 1] === next[end - 1]) {
            to--;
            end--;
          }
          inserted = end - from;
        }
        for (const anchor of anchors.values()) {
          if (anchor.key !== key || anchor.index === null) continue;
          if (next === undefined || (anchor.index > from && anchor.index < to)) anchor.index = null;
          else if (anchor.index >= to) anchor.index += inserted - (to - from);
        }
        for (const listener of [...field.listeners]) listener(next ?? "", source);
      }
    },
    close: () => {
      closed = true;
      anchors.clear();
      for (const field of fields.values()) field.listeners.clear();
      fields.clear();
    },
  };
}
