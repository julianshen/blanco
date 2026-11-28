import type { Id, Scene, SceneEdge, SceneNode } from "./scene";
import { compareOrder } from "./order";

/** [draft] Read-only lookup shape. Root children are keyed by null, not a sentinel id. */
export interface SceneIndexes {
  readonly nodesById: ReadonlyMap<Id, SceneNode>;
  readonly edgesById: ReadonlyMap<Id, SceneEdge>;
  readonly childrenByParent: ReadonlyMap<Id | null, readonly SceneNode[]>;
  readonly edgesByTarget: ReadonlyMap<Id, readonly SceneEdge[]>;
  readonly nodesByAsset: ReadonlyMap<Id, readonly SceneNode[]>;
}

class ImmutableMap<K, V> implements ReadonlyMap<K, V> {
  readonly #map: Map<K, V>;
  constructor(entries: Iterable<readonly [K, V]>) {
    this.#map = new Map(entries);
    Object.freeze(this);
  }
  get size(): number {
    return this.#map.size;
  }
  get(key: K): V | undefined {
    return this.#map.get(key);
  }
  has(key: K): boolean {
    return this.#map.has(key);
  }
  entries(): MapIterator<[K, V]> {
    return this.#map.entries();
  }
  keys(): MapIterator<K> {
    return this.#map.keys();
  }
  values(): MapIterator<V> {
    return this.#map.values();
  }
  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }
  forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
    for (const [key, value] of this.#map) callback.call(thisArg, value, key, this);
  }
}

function frozenCopy<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value))
    return Object.freeze(value.map((item: unknown) => frozenCopy(item))) as T;
  return Object.freeze(
    Object.fromEntries(
      Object.entries(value).map(([key, item]: [string, unknown]) => [key, frozenCopy(item)]),
    ),
  ) as T;
}

function append<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const group = map.get(key);
  if (group) group.push(value);
  else map.set(key, [value]);
}

function freezeGroups<K, V>(groups: Map<K, V[]>): ReadonlyMap<K, readonly V[]> {
  return new ImmutableMap([...groups].map(([key, group]) => [key, Object.freeze(group)] as const));
}

/**
 * Stable-id indexes over an immutable detached snapshot. [arch p5]
 * [draft] Input must have unique object ids; validateScene diagnoses duplicates first.
 * Related-edge and asset-reference lists retain scene order; children use compareOrder.
 */
export function indexScene(scene: Scene): SceneIndexes {
  const snapshot = frozenCopy(scene);
  const nodes = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const edges = new Map(snapshot.edges.map((edge) => [edge.id, edge]));
  const children = new Map<Id | null, SceneNode[]>();
  const targets = new Map<Id, SceneEdge[]>();
  const assets = new Map<Id, SceneNode[]>();
  for (const node of nodes.values()) {
    append(children, node.parentId, node);
    for (const id of new Set(node.assetIds)) append(assets, id, node);
  }
  for (const group of children.values()) group.sort(compareOrder);
  for (const edge of edges.values()) {
    const ids = new Set<Id>();
    for (const endpoint of [edge.a, edge.b])
      if (endpoint.kind === "bound") ids.add(endpoint.target);
    for (const id of ids) append(targets, id, edge);
  }
  return Object.freeze({
    nodesById: new ImmutableMap(nodes),
    edgesById: new ImmutableMap(edges),
    childrenByParent: freezeGroups(children),
    edgesByTarget: freezeGroups(targets),
    nodesByAsset: freezeGroups(assets),
  });
}
