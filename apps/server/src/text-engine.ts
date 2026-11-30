import { createHash } from "node:crypto";
import * as Y from "yjs";
import type {
  Engine,
  Id,
  Op,
  ProblemCode,
  Result,
  Scene,
  TextAddress,
  TextEditOp,
} from "@blanco/model";
import { parseTextKey, textKey } from "@blanco/model";

/** One named text field's isolated Yjs document. [R-12] */
export interface EngineField {
  readonly at: TextAddress;
  readonly data: Uint8Array;
}

/** Engine state keyed by `(owner kind, owner id, field key)`. [R-12] */
export type EngineState = Map<string, EngineField>;

const TEXT_NAME = "text";

function failure<T>(code: ProblemCode, message: string, target?: Id): Result<T> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "text-engine",
      retryable: false,
      ...(target === undefined ? {} : { affected: [target] }),
    },
  };
}

export function fieldKey(at: TextAddress): string {
  textKey(at);
  return JSON.stringify(
    "nodeId" in at
      ? ["node", at.nodeId, at.partId ?? null, at.field]
      : ["edge", at.edgeId, null, at.field],
  );
}

function ownerKey(at: TextAddress): string {
  return "nodeId" in at ? `node:${at.nodeId}` : `edge:${at.edgeId}`;
}

function copyAddress(at: TextAddress): TextAddress {
  return "nodeId" in at
    ? at.partId === undefined
      ? { nodeId: at.nodeId, field: at.field }
      : { nodeId: at.nodeId, partId: at.partId, field: at.field }
    : { edgeId: at.edgeId, field: at.field };
}

export function encodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function decodeBase64(value: string): Uint8Array | undefined {
  if (value.length === 0) return new Uint8Array();
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
  return new Uint8Array(Buffer.from(value, "base64"));
}

/** Fixed per-field identity so replay seeds the same structs as the live path. */
function clientId(at: TextAddress): number {
  // Preserve the seed IDs already referenced by normalized text updates in the log.
  const seed = `${ownerKey(at)}:${textKey(at)}`;
  const digest = createHash("sha256").update(seed).digest();
  const value = digest.readUInt32BE(0) % 0x7fffffff;
  return value === 0 ? 1 : value;
}

function freshDoc(at: TextAddress, field: EngineField | undefined): Y.Doc {
  const doc = new Y.Doc();
  if (field) Y.applyUpdate(doc, field.data, "checkpoint");
  else doc.clientID = clientId(at);
  return doc;
}

function textOf(doc: Y.Doc): Y.Text | undefined {
  try {
    return doc.getText(TEXT_NAME);
  } catch {
    return undefined;
  }
}

function holdsOnlyText(doc: Y.Doc, text: Y.Text): boolean {
  if (doc.share.size !== 1 || !doc.share.has(TEXT_NAME)) return false;
  if (doc.store.pendingStructs !== null || doc.store.pendingDs !== null) return false;
  // A root name is untyped on the wire. Inspect the integrated items for map entries,
  // embedded types, and other content that a pre-created Y.Text would otherwise accept.
  for (const structs of doc.store.clients.values()) {
    for (const item of structs) {
      if (
        !(item instanceof Y.Item) ||
        item.parent !== text ||
        item.parentSub !== null ||
        !(item.content instanceof Y.ContentString || item.content instanceof Y.ContentDeleted)
      )
        return false;
    }
  }
  return true;
}

function seededText(doc: Y.Doc, text: string): void {
  const value = textOf(doc);
  if (!value) return;
  const current = value.toJSON();
  if (current === text) return;
  doc.transact(() => {
    if (current.length > 0) value.delete(0, current.length);
    if (text.length > 0) value.insert(0, text);
  });
}

function sceneText(scene: Scene, at: TextAddress): string | undefined {
  const record =
    "nodeId" in at
      ? scene.nodes.find((node) => node.id === at.nodeId)
      : scene.edges.find((edge) => edge.id === at.edgeId);
  if (!record) return undefined;
  const key = textKey(at);
  return Object.hasOwn(record.texts, key) ? (record.texts[key] ?? "") : "";
}

export function engineStateFromCheckpoint(
  state: readonly { readonly at: TextAddress; readonly data: string }[],
): EngineState {
  const engine: EngineState = new Map();
  for (const field of state) {
    const data = decodeBase64(field.data);
    if (!data) continue;
    engine.set(fieldKey(field.at), { at: copyAddress(field.at), data });
  }
  return engine;
}

export function engineStateToCheckpoint(
  engine: EngineState,
): readonly { readonly at: TextAddress; readonly data: string }[] {
  return [...engine.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, field]) => ({ at: copyAddress(field.at), data: encodeBase64(field.data) }));
}

/** Applies `text.edit` updates to isolated per-field documents. [R-12, hard rule 1] */
export class RoomTextEngine {
  readonly state: EngineState;
  readonly #docs = new Map<string, Y.Doc>();
  readonly #normalized = new WeakMap<TextEditOp, string>();

  constructor(
    state: EngineState,
    private readonly engine: Engine,
  ) {
    this.state = new Map(state);
  }

  apply(current: string, op: TextEditOp): Result<string> {
    if (op.engine !== this.engine)
      return failure(
        "INCOMPATIBLE_VERSION",
        `The board uses ${this.engine}`,
        this.addressId(op.at),
      );
    let key: string;
    let at: TextAddress;
    try {
      key = fieldKey(op.at);
      at = copyAddress(op.at);
    } catch {
      return failure("VALIDATION", "Invalid text address");
    }
    const base = decodeBase64(op.base);
    if (!base) return failure("VALIDATION", "The base is not a state vector", this.addressId(at));
    try {
      Y.decodeStateVector(base);
    } catch {
      return failure("VALIDATION", "The base is not a state vector", this.addressId(at));
    }
    const data = decodeBase64(op.data);
    if (!data) return failure("VALIDATION", "The update is not base64", this.addressId(at));
    let doc = this.#docs.get(key);
    if (!doc) {
      doc = freshDoc(at, this.state.get(key));
      this.#docs.set(key, doc);
    }
    const value = textOf(doc);
    if (!value)
      return failure("VALIDATION", "The text field has the wrong type", this.addressId(at));
    const reset = value.toJSON() !== current;
    if (reset) seededText(doc, current);
    const before = Y.encodeStateVector(doc);
    let confined: boolean;
    try {
      confined = doc.transact(() => {
        Y.applyUpdate(doc, data, "server");
        // Check before Yjs garbage-collects content deleted by this update.
        return holdsOnlyText(doc, value);
      }, "server");
    } catch {
      return failure("VALIDATION", "The update could not be integrated", this.addressId(at));
    }
    if (!confined)
      return failure(
        "VALIDATION",
        "The update must contain only the addressed text",
        this.addressId(at),
      );
    const encoded = Y.encodeStateAsUpdate(doc);
    this.state.set(key, { at, data: encoded });
    const diff = reset ? encoded : Y.encodeStateAsUpdate(doc, before);
    this.#normalized.set(op, encodeBase64(diff));
    return { ok: true, value: value.toJSON() };
  }

  /** The update a client should merge: the minimal delta unless the field was reseeded. */
  normalize(ops: readonly Op[]): Op[] {
    return ops.map((op) => {
      if (op.op !== "text.edit") return op;
      const data = this.#normalized.get(op);
      return data === undefined ? op : { ...op, data };
    });
  }

  /** Prevents the next update from merging against a stale document. */
  reconcile(ops: readonly Op[], scene: Scene): void {
    const touched = new Map<string, TextAddress>();
    const dropped = new Set<string>();
    for (const op of ops) {
      if (op.op === "text.edit" || op.op === "text.replaceIf") {
        touched.set(fieldKey(op.at), copyAddress(op.at));
      } else if (op.op === "node.add") {
        for (const key of Object.keys(op.node.texts)) {
          try {
            const at = parseTextKey(op.node.id, key, "node");
            touched.set(fieldKey(at), at);
          } catch {
            continue;
          }
        }
      } else if (op.op === "edge.put") {
        for (const key of Object.keys(op.texts ?? {})) {
          const at = { edgeId: op.id, field: key };
          touched.set(fieldKey(at), at);
        }
      } else if (op.op === "node.remove") {
        dropped.add(`node:${op.id}`);
      } else if (op.op === "edge.remove") {
        dropped.add(`edge:${op.id}`);
      }
    }
    for (const [key, field] of [...this.state]) {
      if (dropped.has(ownerKey(field.at))) {
        this.state.delete(key);
        this.#docs.delete(key);
      }
    }
    for (const [key, at] of touched) {
      const text = sceneText(scene, at);
      if (text === undefined) {
        this.state.delete(key);
        this.#docs.delete(key);
        continue;
      }
      let doc = this.#docs.get(key);
      const existing = this.state.get(key);
      if (!doc) {
        if (!existing && text === "") continue;
        doc = freshDoc(at, existing);
        this.#docs.set(key, doc);
      }
      const value = textOf(doc);
      if (!value) continue;
      if (value.toJSON() !== text) seededText(doc, text);
      this.state.set(key, { at, data: Y.encodeStateAsUpdate(doc) });
    }
  }

  private addressId(at: TextAddress): Id {
    return "nodeId" in at ? at.nodeId : at.edgeId;
  }
}
