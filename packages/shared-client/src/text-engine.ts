import * as Y from "yjs";
import { parseTextKey, textKey, textSeedClientId } from "@blanco/model";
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

/** One named text field's isolated Yjs document. [R-12] */
export interface FieldDocument {
  readonly at: TextAddress;
  readonly data: Uint8Array;
}

const TEXT_NAME = "text";
const EMPTY_STATE_VECTOR = "AA==";

function failure<T>(code: ProblemCode, message: string, target?: Id): Result<T> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "text-field",
      retryable: false,
      ...(target === undefined ? {} : { affected: [target] }),
    },
  };
}

/** Injective field key. Colon-bearing ids stay separate (TASK70-V02). */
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
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function decodeBase64(value: string): Uint8Array | undefined {
  if (value.length === 0) return new Uint8Array();
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return undefined;
  }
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

function sceneText(scene: Scene, at: TextAddress): string | undefined {
  const record =
    "nodeId" in at
      ? scene.nodes.find((node) => node.id === at.nodeId)
      : scene.edges.find((edge) => edge.id === at.edgeId);
  if (!record) return undefined;
  const key = textKey(at);
  return Object.hasOwn(record.texts, key) ? (record.texts[key] ?? "") : "";
}

/** One Yjs document per field, used by the adapter and its testing authority. [R-12] */
export class TextFields {
  readonly #docs = new Map<string, Y.Doc>();
  readonly #addresses = new Map<string, TextAddress>();
  readonly #normalized = new WeakMap<TextEditOp, string>();

  static fromCheckpoint(
    state: readonly { readonly at: TextAddress; readonly data: string }[],
  ): TextFields {
    const fields = new TextFields();
    fields.load(state);
    return fields;
  }

  clone(): TextFields {
    const fields = new TextFields();
    for (const [key, doc] of this.#docs) {
      const at = this.#addresses.get(key);
      if (!at) continue;
      fields.#load(key, at, Y.encodeStateAsUpdate(doc));
    }
    return fields;
  }

  load(state: readonly { readonly at: TextAddress; readonly data: string }[]): void {
    this.#docs.clear();
    this.#addresses.clear();
    for (const field of state) {
      const data = decodeBase64(field.data);
      if (!data) continue;
      try {
        this.#load(fieldKey(field.at), copyAddress(field.at), data);
      } catch {
        continue;
      }
    }
  }

  exportState(): readonly { readonly at: TextAddress; readonly data: string }[] {
    return [...this.#docs.entries()]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .flatMap(([key, doc]) => {
        const at = this.#addresses.get(key);
        return at === undefined
          ? []
          : [{ at: copyAddress(at), data: encodeBase64(Y.encodeStateAsUpdate(doc)) }];
      });
  }

  /** Seed every field named by a scene. The authority uses this for its baseline. */
  seedScene(scene: Scene): void {
    const remember = (at: TextAddress, text: string): void => {
      this.docFor(at, text);
    };
    for (const node of scene.nodes)
      for (const key of Object.keys(node.texts)) {
        try {
          remember(parseTextKey(node.id, key, "node"), node.texts[key] ?? "");
        } catch {
          continue;
        }
      }
    for (const edge of scene.edges)
      for (const key of Object.keys(edge.texts))
        remember({ edgeId: edge.id, field: key }, edge.texts[key] ?? "");
  }

  text(at: TextAddress, current?: string): string | undefined {
    const doc = this.docFor(at, current);
    return doc === undefined ? undefined : textOf(doc)?.toJSON();
  }

  apply(current: string, op: TextEditOp, engine: Engine = "yjs-v1"): Result<string> {
    if (op.engine !== engine)
      return failure("INCOMPATIBLE_VERSION", `The board uses ${engine}`, this.addressId(op.at));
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
    const existing = this.#docs.get(key);
    const doc = existing ? new Y.Doc() : this.seededDoc(at, current);
    if (existing) Y.applyUpdate(doc, Y.encodeStateAsUpdate(existing), "checkpoint");
    const value = textOf(doc);
    if (!value)
      return failure("VALIDATION", "The text field has the wrong type", this.addressId(at));
    const reset = value.toJSON() !== current;
    if (reset) this.seed(doc, current);
    const before = Y.encodeStateVector(doc);
    let confined: boolean;
    try {
      confined = doc.transact(() => {
        Y.applyUpdate(doc, data, "shared-client");
        return holdsOnlyText(doc, value);
      }, "shared-client");
    } catch {
      return failure("VALIDATION", "The update could not be integrated", this.addressId(at));
    }
    if (!confined)
      return failure(
        "VALIDATION",
        "The update must contain only the addressed text",
        this.addressId(at),
      );
    const diff = reset ? Y.encodeStateAsUpdate(doc) : Y.encodeStateAsUpdate(doc, before);
    this.#docs.set(key, doc);
    this.#addresses.set(key, at);
    this.#normalized.set(op, encodeBase64(diff));
    return { ok: true, value: value.toJSON() };
  }

  normalize(ops: readonly Op[]): Op[] {
    return ops.map((op) => {
      if (op.op !== "text.edit") return op;
      const data = this.#normalized.get(op);
      return data === undefined ? op : { ...op, data };
    });
  }

  /** Store full field history in the journal; the submitted wire operation stays a delta. */
  journalOps(ops: readonly Op[]): readonly Op[] {
    return ops.map((op) => {
      if (op.op !== "text.edit") return op;
      const doc = this.#docs.get(fieldKey(op.at));
      return doc
        ? { ...op, base: EMPTY_STATE_VECTOR, data: encodeBase64(Y.encodeStateAsUpdate(doc)) }
        : op;
    });
  }

  edit(
    at: TextAddress,
    from: number,
    to: number,
    insert: string,
    current: string,
  ): Result<{ readonly base: string; readonly data: string; readonly text: string }> {
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to < from ||
      to > current.length
    )
      return failure("CONFLICT", "The text range is no longer available", this.addressId(at));
    const doc = this.docFor(at, current);
    const value = doc === undefined ? undefined : textOf(doc);
    if (!doc || !value) return failure("DELETED", "The text object is gone", this.addressId(at));
    if (value.toJSON() !== current) this.seed(doc, current);
    const base = Y.encodeStateVector(doc);
    doc.transact(() => {
      if (to > from) value.delete(from, to - from);
      if (insert.length > 0) value.insert(from, insert);
    }, "local");
    return {
      ok: true,
      value: {
        base: encodeBase64(base),
        data: encodeBase64(Y.encodeStateAsUpdate(doc, base)),
        text: value.toJSON(),
      },
    };
  }

  anchorAt(at: TextAddress, index: number, current: string): string | null {
    const doc = this.docFor(at, current);
    const value = doc === undefined ? undefined : textOf(doc);
    if (!doc || !value || index < 0 || index > value.length) return null;
    return encodeBase64(
      Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(value, index)),
    );
  }

  indexOf(at: TextAddress, encoded: string, current: string): number | null {
    const bytes = decodeBase64(encoded);
    if (!bytes) return null;
    const doc = this.docFor(at, current);
    const value = doc === undefined ? undefined : textOf(doc);
    if (!doc || !value) return null;
    try {
      const absolute = Y.createAbsolutePositionFromRelativePosition(
        Y.decodeRelativePosition(bytes),
        doc,
        false,
      );
      return absolute?.type === value ? absolute.index : null;
    } catch {
      return null;
    }
  }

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
    for (const [key, at] of [...this.#addresses]) {
      if (dropped.has(ownerKey(at))) {
        this.#docs.delete(key);
        this.#addresses.delete(key);
      }
    }
    for (const [key, at] of touched) {
      const text = sceneText(scene, at);
      if (text === undefined) {
        this.#docs.delete(key);
        this.#addresses.delete(key);
        continue;
      }
      const doc = this.docFor(at, text);
      if (!doc) continue;
      const value = textOf(doc);
      if (!value) continue;
      if (value.toJSON() !== text) this.seed(doc, text);
    }
  }

  #load(key: string, at: TextAddress, data: Uint8Array): void {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, data, "checkpoint");
    const value = textOf(doc);
    if (!value || !holdsOnlyText(doc, value)) return;
    this.#docs.set(key, doc);
    this.#addresses.set(key, at);
  }

  private docFor(at: TextAddress, current: string | undefined): Y.Doc | undefined {
    const key = fieldKey(at);
    const existing = this.#docs.get(key);
    if (existing) return existing;
    if (current === undefined) return undefined;
    const doc = this.seededDoc(at, current);
    this.#docs.set(key, doc);
    this.#addresses.set(key, copyAddress(at));
    return doc;
  }

  private seededDoc(at: TextAddress, current: string): Y.Doc {
    const doc = new Y.Doc();
    doc.clientID = textSeedClientId(at);
    if (current.length > 0) this.seed(doc, current);
    return doc;
  }

  private seed(doc: Y.Doc, text: string): void {
    const value = textOf(doc);
    if (!value) return;
    const current = value.toJSON();
    if (current === text) return;
    doc.transact(() => {
      if (current.length > 0) value.delete(0, current.length);
      if (text.length > 0) value.insert(0, text);
    }, "seed");
  }

  private addressId(at: TextAddress): Id {
    return "nodeId" in at ? at.nodeId : at.edgeId;
  }
}
