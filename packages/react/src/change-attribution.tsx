import { useSyncExternalStore, type ReactNode } from "react";
import type { Editor } from "@blanco/editor";
import type { Cleanup, Id, Scene, SceneNode } from "@blanco/model";
import type { Change } from "@blanco/session";
import { color, size, type as typography } from "@blanco/theme";

interface Attribution {
  readonly name: string;
  readonly verb: string;
}

interface Deletion {
  readonly name: string;
  readonly object: string;
  readonly epoch: number;
}

export interface ChangeAttributionStore {
  readonly updates: () => ReadonlyMap<Id, Attribution>;
  readonly deletions: () => ReadonlyMap<Id, Deletion>;
  readonly subscribe: (listener: () => void) => Cleanup;
  dispose(): void;
}

const duration = 5_000;

function historyVerb(description: string | undefined): string {
  const word = description
    ?.trim()
    .toLowerCase()
    .match(/^[a-z]+\b/)?.[0];
  if (!word) return "updated";
  switch (word) {
    case "set":
    case "unset":
    case "cut":
    case "put":
      return word;
    case "draw":
      return "drew";
    case "drag":
      return "dragged";
    case "undo":
      return "undid";
    case "redo":
      return "redid";
  }
  if (word.endsWith("ed")) return word;
  if (word.endsWith("e")) return `${word}d`;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ied`;
  return `${word}ed`;
}

function deletedObject(editor: Editor, scene: Scene, id: Id): string | undefined {
  const node = scene.nodes.find((record) => record.id === id);
  if (node) {
    const title = node.texts["title"]?.trim();
    if (title) return title;
    return editor.shape(node.type)?.accessibleName(node) ?? id;
  }
  const edge = scene.edges.find((record) => record.id === id);
  if (!edge) return undefined;
  const label = edge.texts["label"]?.trim() ?? "";
  return label === "" ? id : label;
}

/** Per-view attribution. [draft] Live update captions last five seconds. */
export function createChangeAttributionStore(editor: Editor): ChangeAttributionStore {
  let updates = new Map<Id, Attribution>();
  let deletions = new Map<Id, Deletion>();
  let snapshot = editor.session.snapshot();
  let previous = snapshot;
  const subscriptions = new Set<() => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const announce = (): void => {
    for (const listener of [...subscriptions]) {
      if (subscriptions.has(listener)) listener();
    }
  };
  const receive = (change: Change): void => {
    if (change.snapshot !== snapshot) {
      previous = snapshot;
      snapshot = change.snapshot;
      if (previous.epoch !== snapshot.epoch) {
        previous = snapshot;
        if (updates.size || deletions.size) {
          updates = new Map();
          deletions = new Map();
          announce();
        }
      }
    }
    const { affected, attribution, source } = change;
    if (!affected.length) return;
    if (source === "local") {
      if (!affected.some((id) => updates.has(id))) return;
      const remaining = new Map(updates);
      for (const id of affected) remaining.delete(id);
      updates = remaining;
      announce();
      return;
    }
    if (!attribution) return;

    const name = attribution.actor.name.trim() || attribution.actor.id;
    const update = { name, verb: historyVerb(attribution.description) };
    const live = new Set([...snapshot.scene.nodes, ...snapshot.scene.edges].map(({ id }) => id));
    const changed = new Map(updates);
    const removed = new Map(deletions);
    const expiring: Id[] = [];
    for (const id of affected) {
      if (live.has(id)) {
        changed.set(id, update);
        expiring.push(id);
      } else {
        changed.delete(id);
        const object = deletedObject(editor, previous.scene, id);
        if (object !== undefined) removed.set(id, { name, object, epoch: snapshot.epoch });
      }
    }
    updates = changed;
    deletions = removed;
    if (expiring.length) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        const next = new Map(updates);
        for (const id of expiring) {
          if (next.get(id) === update) next.delete(id);
        }
        if (next.size === updates.size) return;
        updates = next;
        announce();
      }, duration);
      timers.add(timer);
    }
    announce();
  };
  const stop = editor.session.subscribe(receive);

  return {
    updates: () => updates,
    deletions: () => deletions,
    subscribe(listener) {
      subscriptions.add(listener);
      return () => {
        subscriptions.delete(listener);
      };
    },
    dispose() {
      stop();
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      subscriptions.clear();
    },
  };
}

function objectType(editor: Editor, node: SceneNode): string {
  const label = editor.shape(node.type)?.accessibleName(node);
  const modelName = node.type.split(".").at(-1) ?? "object";
  const name = label?.split(":")[0]?.trim();
  if (name?.toLowerCase() === "kanban card") return "card";
  return name ? name.toLowerCase() : modelName;
}

export function AttributionLine({
  store,
  editor,
  nodes,
}: {
  readonly store: ChangeAttributionStore;
  readonly editor: Editor;
  readonly nodes: readonly SceneNode[];
}): ReactNode {
  const updates = useSyncExternalStore(store.subscribe, store.updates);
  return nodes.map((node) => {
    const update = updates.get(node.id);
    if (!update) return null;
    return (
      <p
        key={node.id}
        style={{
          margin: 0,
          paddingInline: size.space["4"],
          color: color["text.secondary"],
          fontSize: typography.caption.size,
          fontWeight: typography.caption.weight,
          lineHeight: typography.caption.lineHeight,
        }}
      >
        {`${update.name} just ${update.verb} this ${objectType(editor, node)}.`}
      </p>
    );
  });
}
