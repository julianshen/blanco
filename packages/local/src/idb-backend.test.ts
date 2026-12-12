import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { canonicalJson } from "@blanco/model";
import type { Op, Result, Scene, SceneNode } from "@blanco/model";
import { createRuleSet } from "@blanco/rules";
import type { ShapeDefinition } from "@blanco/rules";
import { defineAdapterContract } from "@blanco/session";
import type { Session } from "@blanco/session";
import { createLocalAdapter } from "./adapter";
import type { LocalBackend, LocalClock } from "./backend";
import { createIndexedDbBackend } from "./idb-backend";
import { idbRequest } from "./idb";
import type { TabOwnership } from "./ownership";
import {
  LEASE,
  LOCAL_DB_NAME,
  LOCAL_DB_VERSION,
  LOCAL_STORES,
  type BoardRecord,
  type JournalRecord,
  type LeaseRecord,
  type NodeRecord,
  type PrivateStateRecord,
} from "./store";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeNode(id: string): SceneNode {
  return {
    id,
    type: "test.card",
    v: 1,
    parentId: null,
    order: "h",
    pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
    props: {},
    texts: { title: "abcdef" },
    assetIds: [],
  };
}

function seed(): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "board",
    title: "",
    nodes: [makeNode("a"), makeNode("b")],
    edges: [],
    assets: [],
  };
}

function makeRules() {
  const shape: ShapeDefinition = {
    type: "test.card",
    v: 1,
    defaults: () => makeNode("a"),
    validate: () => [],
    migrateOne: (n, from) => ({ ok: true, value: { ...n, v: from + 1 } }),
    geometry: { bounds: (n) => n.pose, hitTest: () => true, ports: () => [] },
    accessibleName: (n) => n.id,
    fieldAccess: (path) => (path[0] === "secret" ? "command-only" : "writable"),
  };
  return unwrap(
    createRuleSet({
      shapes: [shape],
      rules: [
        {
          pluginId: "test",
          version: "1",
          authorizeAndExpand: (ctx, command) => {
            if (command === "test.clear") {
              return {
                ok: true,
                value: {
                  ops: [],
                  privateWrites: [{ key: "counter", value: null }],
                  warnings: [],
                },
              };
            }
            const prior = ctx.readPrivate("counter");
            const n = (typeof prior === "number" ? prior : 0) + 1;
            return {
              ok: true,
              value: {
                ops: [{ op: "field.set", target: "node", id: "a", path: ["n"], value: n }],
                privateWrites: [{ key: "counter", value: n }],
                warnings: [],
              },
            };
          },
          validateFinal: () => [],
          onTargetRemoved: () => "free-endpoint",
        },
      ],
    }),
  );
}

function fakeClock() {
  let now = 1000;
  const callbacks = new Set<() => void>();
  const clock: LocalClock = {
    now: () => now,
    every: (_ms, run) => {
      callbacks.add(run);
      return () => {
        callbacks.delete(run);
      };
    },
  };
  return {
    clock,
    advance: (ms: number) => {
      now += ms;
    },
    tick: () => {
      for (const run of callbacks) run();
    },
  };
}

async function openIdb(
  backend: LocalBackend,
  time = fakeClock(),
  tabId = "A",
  boardId = "board",
): Promise<Session> {
  return unwrap(
    await createLocalAdapter({
      backend,
      clock: time.clock,
      actorId: "owner",
      tabId,
      rules: makeRules(),
    }).open({ boardId }),
  );
}

async function initBoard(session: Session, input = seed()): Promise<void> {
  const receipt = unwrap(session.submit(input.nodes.map((n) => ({ op: "node.add", node: n }))));
  unwrap(await receipt.settled);
}

function setN(n: number): Op[] {
  return [{ op: "field.set", target: "node", id: "a", path: ["n"], value: n }];
}

async function flush(): Promise<void> {
  for (let i = 0; i < 16; i++) {
    await new Promise((r) => setTimeout(r, 0));
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function factoryWithOpen(factory: IDBFactory, open: IDBFactory["open"]): IDBFactory {
  return {
    open,
    cmp: factory.cmp.bind(factory),
    deleteDatabase: factory.deleteDatabase.bind(factory),
    databases: factory.databases.bind(factory),
  };
}

async function createVersionOne(factory: IDBFactory): Promise<IDBDatabase> {
  const request = factory.open(LOCAL_DB_NAME, 1);
  request.onupgradeneeded = () => {
    for (const [name, definition] of Object.entries(LOCAL_STORES)) {
      if (name === "txnDrafts") continue;
      const store = request.result.createObjectStore(name, { keyPath: [...definition.keyPath] });
      for (const [index, keys] of Object.entries<readonly string[]>(definition.indexes)) {
        store.createIndex(index, [...keys]);
      }
    }
  };
  return idbRequest(request);
}

defineAdapterContract(
  "local IndexedDB adapter",
  {
    seed,
    open: async (input) => {
      const backend = createIndexedDbBackend({ factory: new IDBFactory() });
      const session = await openIdb(backend);
      await initBoard(session, input);
      return session;
    },
    validChange: () => ({
      ops: setN(1),
      applied: (after) => after.nodes.find((n) => n.id === "a")?.props["n"] === 1,
    }),
    rejectedOps: () => [{ op: "field.set", target: "node", id: "a", path: ["secret"], value: 1 }],
    textAddress: () => ({ nodeId: "a", field: "title" }),
    settle: async () => {
      await flush();
    },
  },
  { describe, it, expect },
);

describe("IndexedDB local backend", () => {
  it("writes only affected nodes on a 1,000-node board", async () => {
    const base = new IDBFactory();
    let nodePuts = 0;
    let tracking = false;

    const wrappedFactory = {
      open(name: string, version?: number) {
        const req = base.open(name, version);
        req.addEventListener("success", () => {
          const db = req.result;
          const origTx = db.transaction.bind(db);
          db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
            const tx = origTx(storeNames, mode);
            const origObjectStore = tx.objectStore.bind(tx);
            tx.objectStore = (storeName: string) => {
              const store = origObjectStore(storeName);
              if (storeName === "nodes") {
                const origPut = store.put.bind(store);
                store.put = ((value: unknown, key?: IDBValidKey) => {
                  if (tracking) nodePuts += 1;
                  return origPut(value, key);
                }) as typeof store.put;
              }
              return store;
            };
            return tx;
          }) as typeof db.transaction;
        });
        return req;
      },
      cmp: base.cmp.bind(base),
      databases: base.databases.bind(base),
      deleteDatabase: base.deleteDatabase.bind(base),
    };

    const manyNodes = Array.from({ length: 1000 }, (_, i) => makeNode(`n-${String(i)}`));
    const backend = createIndexedDbBackend({ factory: wrappedFactory });
    const session = await openIdb(backend);
    for (let start = 0; start < 1000; start += 100) {
      const batch = manyNodes
        .slice(start, start + 100)
        .map((n) => ({ op: "node.add", node: n }) as const);
      unwrap(await unwrap(session.submit(batch)).settled);
    }

    tracking = true;
    nodePuts = 0;
    unwrap(
      await unwrap(
        session.submit([{ op: "field.set", target: "node", id: "n-500", path: ["n"], value: 42 }]),
      ).settled,
    );
    expect(nodePuts).toBe(1);
    await session.close();
  });

  it("hard rule 8: applyTransaction does not resolve until transaction oncomplete fires", async () => {
    const base = new IDBFactory();
    let holdNextTx = false;
    let putSucceeded = false;
    let resolvedAtPutSuccess: boolean | undefined;
    let completed = false;
    let resolved = false;

    const wrappedFactory = {
      open(name: string, version?: number) {
        const req = base.open(name, version);
        req.addEventListener("success", () => {
          const db = req.result;
          const origTx = db.transaction.bind(db);
          db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
            const tx = origTx(storeNames, mode);
            if (holdNextTx && mode === "readwrite") {
              holdNextTx = false;
              const origObjectStore = tx.objectStore.bind(tx);
              tx.objectStore = (storeName: string) => {
                const store = origObjectStore(storeName);
                if (storeName === "boards") {
                  const origPut = store.put.bind(store);
                  store.put = ((value: unknown, key?: IDBValidKey) => {
                    const putReq = origPut(value, key);
                    putReq.addEventListener("success", () => {
                      putSucceeded = true;
                      resolvedAtPutSuccess = resolved;
                    });
                    return putReq;
                  }) as typeof store.put;
                }
                return store;
              };
              tx.addEventListener("complete", () => {
                completed = true;
              });
            }
            return tx;
          }) as typeof db.transaction;
        });
        return req;
      },
      cmp: base.cmp.bind(base),
      databases: base.databases.bind(base),
      deleteDatabase: base.deleteDatabase.bind(base),
    };

    const backend = createIndexedDbBackend({ factory: wrappedFactory });
    const leaseRes = unwrap(await backend.takeLease("board", "A", 1000));
    expect(leaseRes.kind).toBe("acquired");
    if (leaseRes.kind !== "acquired") return;

    holdNextTx = true;
    const res = await backend
      .applyTransaction(
        {
          board: {
            boardId: "board",
            title: "",
            origin: "local",
            epoch: 0,
            head: 1,
            localSeq: 1,
            formatVersion: 1,
            pluginVersions: {},
            openedAt: 1000,
          },
          scene: seed(),
          affected: ["a", "b"],
          removed: [],
          journal: {
            boardId: "board",
            epoch: 0,
            txnId: "t1",
            localSeq: 1,
            actorId: "owner",
            ops: [],
            submitted: [],
            digest: "d".repeat(64),
            dependsOn: [],
            undo: [],
            description: "",
            at: 1000,
          },
          privateWrites: [],
        },
        leaseRes.claim,
      )
      .then((r) => {
        resolved = true;
        return r;
      });

    expect(putSucceeded).toBe(true);
    expect(resolvedAtPutSuccess).toBe(false);
    expect(completed).toBe(true);
    expect(resolved).toBe(true);
    expect(res.ok).toBe(true);
  });

  it("maps QuotaExceededError to QUOTA and rolls back pending suffix while keeping prior commit", async () => {
    const base = new IDBFactory();
    let failNextBoardsPut = false;

    const wrappedFactory = {
      open(name: string, version?: number) {
        const req = base.open(name, version);
        req.addEventListener("success", () => {
          const db = req.result;
          const origTx = db.transaction.bind(db);
          db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
            const tx = origTx(storeNames, mode);
            if (failNextBoardsPut && mode === "readwrite") {
              failNextBoardsPut = false;
              const origObjectStore = tx.objectStore.bind(tx);
              tx.objectStore = (storeName: string) => {
                const store = origObjectStore(storeName);
                if (storeName === "boards") {
                  store.put = (() => {
                    throw new DOMException("Quota exceeded", "QuotaExceededError");
                  }) as typeof store.put;
                }
                return store;
              };
            }
            return tx;
          }) as typeof db.transaction;
        });
        return req;
      },
      cmp: base.cmp.bind(base),
      databases: base.databases.bind(base),
      deleteDatabase: base.deleteDatabase.bind(base),
    };

    const backend = createIndexedDbBackend({ factory: wrappedFactory });
    const session = await openIdb(backend);
    await initBoard(session);

    unwrap(await unwrap(session.submit(setN(1))).settled);
    failNextBoardsPut = true;
    const second = unwrap(session.submit(setN(2)));
    const third = unwrap(session.submit(setN(3)));
    const r2 = await second.settled;
    const r3 = await third.settled;
    expect(r2.ok).toBe(false);
    expect(r3.ok).toBe(false);
    if (!r2.ok) expect(r2.problem.code).toBe("QUOTA");
    expect(session.snapshot().scene.nodes.find((n) => n.id === "a")?.props["n"]).toBe(1);
    await session.close();
  });

  it("fences competing tabs, enforces idempotency across reopen, and preserves scene equality", async () => {
    const factory = new IDBFactory();
    const time = fakeClock();
    const backendA = createIndexedDbBackend({ factory });
    const backendB = createIndexedDbBackend({ factory });

    const tabA = await openIdb(backendA, time, "tab-A");
    await initBoard(tabA);
    unwrap(await unwrap(tabA.submit(setN(10), { txnId: "fixed-txn" })).settled);
    const beforeReopen = canonicalJson(tabA.snapshot().scene);

    // Competing tab B before expiry opens read-only.
    const tabBReadOnly = await openIdb(backendB, time, "tab-B");
    expect(tabBReadOnly.status()).toEqual({ kind: "read-only", reason: "lease" });
    await tabBReadOnly.close();

    // After expiry, tab B takes over and fences tab A.
    time.advance(LEASE.expiresAfter);
    const tabB = await openIdb(backendB, time, "tab-B");
    expect(tabB.status()).toEqual({ kind: "local", durable: true });
    expect(canonicalJson(tabB.snapshot().scene)).toBe(beforeReopen);

    // Tab A's renewal detects fencing and switches to read-only.
    time.tick();
    await flush();
    expect(tabA.status()).toEqual({ kind: "read-only", reason: "lease" });

    // Idempotency across reopen: same txnId + same ops succeeds once; different ops -> ID_REUSE.
    const retry = unwrap(tabB.submit(setN(10), { txnId: "fixed-txn" }));
    expect(unwrap(await retry.settled).seq).toBe(2);
    const reuse = tabB.submit(setN(99), { txnId: "fixed-txn" });
    expect(reuse.ok).toBe(false);
    if (!reuse.ok) expect(reuse.problem.code).toBe("ID_REUSE");

    await tabA.close();
    await tabB.close();
  });

  it("persists store.ts record shapes and privateState writes/deletes across reopen", async () => {
    const factory = new IDBFactory();
    const backend = createIndexedDbBackend({ factory });
    const session = await openIdb(backend);
    await initBoard(session);

    unwrap(
      await unwrap(session.submit([{ op: "domain.run", command: "test.inc", input: {} }])).settled,
    );

    // Inspect raw store.ts records directly from IndexedDB.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
      req.onsuccess = () => {
        resolve(req.result);
      };
      req.onerror = () => {
        reject(req.error ?? new Error("IndexedDB open failed"));
      };
    });

    const readAll = <T>(storeName: string): Promise<T[]> =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => {
          resolve(req.result as T[]);
        };
        req.onerror = () => {
          reject(req.error ?? new Error("IndexedDB read failed"));
        };
      });

    const boards = await readAll<BoardRecord>("boards");
    const nodes = await readAll<NodeRecord>("nodes");
    const journal = await readAll<JournalRecord>("journal");
    const priv = await readAll<PrivateStateRecord>("privateState");
    const leases = await readAll<LeaseRecord>("leases");

    expect(boards[0]?.boardId).toBe("board");
    expect(boards[0]?.head).toBe(2);
    expect(nodes.map((n) => n.boardId)).toEqual(["board", "board"]);
    expect(journal).toHaveLength(2);
    expect(priv).toEqual([{ boardId: "board", key: "counter", value: 1 }]);
    expect(leases[0]?.boardId).toBe("board");
    db.close();

    // Reopen and verify private state is restored; then clear it with null write.
    await session.close();
    const reopened = await openIdb(createIndexedDbBackend({ factory }));
    unwrap(
      await unwrap(reopened.submit([{ op: "domain.run", command: "test.inc", input: {} }])).settled,
    );
    expect(reopened.snapshot().scene.nodes.find((n) => n.id === "a")?.props["n"]).toBe(2);

    unwrap(
      await unwrap(reopened.submit([{ op: "domain.run", command: "test.clear", input: {} }]))
        .settled,
    );
    await reopened.close();

    const afterClear = await openIdb(createIndexedDbBackend({ factory }));
    unwrap(
      await unwrap(afterClear.submit([{ op: "domain.run", command: "test.inc", input: {} }]))
        .settled,
    );
    expect(afterClear.snapshot().scene.nodes.find((n) => n.id === "a")?.props["n"]).toBe(1);
    await afterClear.close();
  });

  it("load returns UNAVAILABLE when indexedDB.open fails or is blocked", async () => {
    const failingFactory = {
      open() {
        throw new Error("SecurityError: storage disabled");
      },
    } as unknown as IDBFactory;

    const backend = createIndexedDbBackend({ factory: failingFactory });
    const loaded = await backend.load("board");
    expect(loaded.ok).toBe(false);
    if (!loaded.ok) expect(loaded.problem.code).toBe("UNAVAILABLE");
  });

  it("arch p12: failing indexedDB.open falls back to a tab-only session with export; a second adapter starts empty; QUOTA still fails open", async () => {
    const failingFactory = {
      open() {
        throw new Error("SecurityError: storage disabled");
      },
    } as unknown as IDBFactory;

    const first = await openIdb(createIndexedDbBackend({ factory: failingFactory }));
    expect(first.status()).toEqual({ kind: "local", durable: false, tabOnly: true });
    expect(first.capabilities).toContain("export");

    await initBoard(first);
    const settled = unwrap(await unwrap(first.submit(setN(7))).settled);
    expect(settled.outcome).toBe("applied");
    expect(first.status()).toEqual({ kind: "local", durable: false, tabOnly: true });
    expect(first.snapshot().scene.nodes.find((n) => n.id === "a")?.props["n"]).toBe(7);

    // Second adapter on the same failing factory starts empty.
    const second = await openIdb(
      createIndexedDbBackend({ factory: failingFactory }),
      fakeClock(),
      "B",
    );
    expect(second.status()).toEqual({ kind: "local", durable: false, tabOnly: true });
    expect(second.snapshot().scene.nodes).toEqual([]);

    await first.close();
    expect(first.status()).toEqual({ kind: "closed" });
    await second.close();

    // QUOTA at open still fails open instead of falling back to tab-only.
    const quotaBackend: LocalBackend = {
      ...createIndexedDbBackend({ factory: new IDBFactory() }),
      takeLease: () =>
        Promise.resolve({
          ok: false,
          problem: { code: "QUOTA", requestId: "board", retryable: false, message: "Quota full" },
        }),
    };
    const quotaOpen = await createLocalAdapter({
      backend: quotaBackend,
      clock: fakeClock().clock,
      actorId: "owner",
      tabId: "A",
      rules: makeRules(),
    }).open({ boardId: "board" });
    expect(quotaOpen.ok).toBe(false);
    if (!quotaOpen.ok) expect(quotaOpen.problem.code).toBe("QUOTA");
  });

  it("IDB10-01: maps async QuotaExceededError on transaction error/abort to QUOTA", async () => {
    const realFactory = new IDBFactory();
    const factory: IDBFactory = {
      open(name: string, version?: number) {
        const req = realFactory.open(name, version);
        req.addEventListener("success", () => {
          const db = req.result;
          const origTx = db.transaction.bind(db);
          db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
            const tx = origTx(storeNames, mode);
            if (mode === "readwrite") {
              const origObjectStore = tx.objectStore.bind(tx);
              tx.objectStore = (storeName: string) => {
                const store = origObjectStore(storeName);
                if (storeName === "nodes") {
                  const origPut = store.put.bind(store);
                  store.put = ((...args: Parameters<IDBObjectStore["put"]>) => {
                    const quotaErr = new DOMException("Quota exceeded", "QuotaExceededError");
                    const errEvent = new Event("error", { bubbles: true, cancelable: true });
                    Object.defineProperty(errEvent, "target", { value: { error: quotaErr } });
                    tx.onerror?.(errEvent);
                    Object.defineProperty(tx, "error", { value: quotaErr, configurable: true });
                    tx.onabort?.(new Event("abort"));
                    return origPut(...args);
                  }) as IDBObjectStore["put"];
                }
                return store;
              };
            }
            return tx;
          }) as IDBDatabase["transaction"];
        });
        return req;
      },
      deleteDatabase: (name: string) => realFactory.deleteDatabase(name),
      cmp: (a: unknown, b: unknown) => realFactory.cmp(a, b),
      databases: () => realFactory.databases(),
    };

    const backend = createIndexedDbBackend({ factory });
    const lease = unwrap(await backend.takeLease("board", "A", 1000));
    if (lease.kind !== "acquired") throw new Error("expected acquired lease");
    const scene = seed();
    const res = await backend.applyTransaction(
      {
        board: {
          boardId: "board",
          title: "t",
          origin: "local",
          epoch: 0,
          head: 1,
          localSeq: 1,
          formatVersion: 1,
          pluginVersions: {},
          openedAt: 1000,
        },
        scene,
        affected: ["a"],
        removed: [],
        privateWrites: [],
        journal: {
          boardId: "board",
          epoch: 0,
          txnId: "t1",
          localSeq: 1,
          actorId: "owner",
          ops: [],
          submitted: [],
          digest: "d".repeat(64),
          dependsOn: [],
          undo: [],
          description: "",
          at: 1000,
        },
      },
      lease.claim,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.problem.code).toBe("QUOTA");
  });

  it("IDB10-02: QuotaExceededError in takeLease preserves QUOTA instead of UNAVAILABLE tab-only fallback", async () => {
    const realFactory = new IDBFactory();
    const factory: IDBFactory = {
      open(name: string, version?: number) {
        const req = realFactory.open(name, version);
        req.addEventListener("success", () => {
          const db = req.result;
          const origTx = db.transaction.bind(db);
          db.transaction = ((storeNames: string | string[], mode?: IDBTransactionMode) => {
            const tx = origTx(storeNames, mode);
            const origObjectStore = tx.objectStore.bind(tx);
            tx.objectStore = (storeName: string) => {
              const store = origObjectStore(storeName);
              if (storeName === "leases") {
                store.put = (() => {
                  throw new DOMException("Quota exceeded", "QuotaExceededError");
                }) as IDBObjectStore["put"];
              }
              return store;
            };
            return tx;
          }) as IDBDatabase["transaction"];
        });
        return req;
      },
      deleteDatabase: (name: string) => realFactory.deleteDatabase(name),
      cmp: (a: unknown, b: unknown) => realFactory.cmp(a, b),
      databases: () => realFactory.databases(),
    };

    const opened = await createLocalAdapter({
      backend: createIndexedDbBackend({ factory }),
      clock: fakeClock().clock,
      actorId: "owner",
      tabId: "A",
      rules: makeRules(),
    }).open({ boardId: "board" });

    expect(opened.ok).toBe(false);
    if (!opened.ok) expect(opened.problem.code).toBe("QUOTA");
  });

  it("IDB10-03: Scene.plugins round-trips through save and reopen", async () => {
    const factory = new IDBFactory();
    const writer = createIndexedDbBackend({ factory });
    const lease = unwrap(await writer.takeLease("board", "A", 1000));
    if (lease.kind !== "acquired") throw new Error("expected acquired lease");
    const sceneWithPlugins: Scene = {
      ...seed(),
      plugins: [
        { id: "plugin.alpha", version: "1.2.3" },
        { id: "plugin.beta", version: "2.0.0" },
      ],
    };
    unwrap(
      await writer.applyTransaction(
        {
          board: {
            boardId: "board",
            title: "With Plugins",
            origin: "local",
            epoch: 0,
            head: 1,
            localSeq: 1,
            formatVersion: 1,
            pluginVersions: { "plugin.alpha": "1.2.3", "plugin.beta": "2.0.0" },
            openedAt: 1000,
          },
          scene: sceneWithPlugins,
          affected: ["a", "b"],
          removed: [],
          privateWrites: [],
          journal: {
            boardId: "board",
            epoch: 0,
            txnId: "t1",
            localSeq: 1,
            actorId: "owner",
            ops: [],
            submitted: [],
            digest: "d".repeat(64),
            dependsOn: [],
            undo: [],
            description: "",
            at: 1000,
          },
        },
        lease.claim,
      ),
    );
    await writer.releaseLease(lease.claim);

    const reopened = await openIdb(createIndexedDbBackend({ factory }));
    expect(reopened.snapshot().scene.plugins).toEqual([
      { id: "plugin.alpha", version: "1.2.3" },
      { id: "plugin.beta", version: "2.0.0" },
    ]);
    // Subsequent submit through adapter preserves scene.plugins in BoardRecord.pluginVersions
    unwrap(await unwrap(reopened.submit(setN(5))).settled);
    await reopened.close();

    const reopenedAgain = await openIdb(createIndexedDbBackend({ factory }));
    expect(reopenedAgain.snapshot().scene.plugins).toEqual([
      { id: "plugin.alpha", version: "1.2.3" },
      { id: "plugin.beta", version: "2.0.0" },
    ]);
    await reopenedAgain.close();
  });

  it("IDB10-04: blocked open closes late-arriving connection and versionchange invalidates cached db", async () => {
    vi.useFakeTimers();
    let lateClose!: ReturnType<typeof vi.fn<() => void>>;
    try {
      lateClose = vi.fn();
      let openReq!: {
        result: unknown;
        error: DOMException | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
        onblocked: (() => void) | null;
        onupgradeneeded: (() => void) | null;
      };
      const blockedFactory = {
        open() {
          openReq = {
            result: { close: lateClose, onversionchange: null },
            error: null,
            onsuccess: null,
            onerror: null,
            onblocked: null,
            onupgradeneeded: null,
          };
          queueMicrotask(() => {
            openReq.onblocked?.();
          });
          return openReq;
        },
      } as unknown as IDBFactory;

      const backend = createIndexedDbBackend({ factory: blockedFactory });
      const loadPromise = backend.load("board");
      await vi.advanceTimersByTimeAsync(5_000);
      openReq.onsuccess?.();
      const loaded = await loadPromise;
      expect(loaded.ok).toBe(false);
      expect(lateClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }

    // The stale handle must stay fenced even before the higher version has committed.
    const realFactory = new IDBFactory();
    let openCount = 0;
    let firstDbCloseSpy: ReturnType<typeof vi.fn<() => void>> | null = null;
    let firstDb: IDBDatabase | null = null;
    const vcFactory: IDBFactory = {
      open(name: string, version?: number) {
        openCount += 1;
        const req = realFactory.open(name, version);
        if (openCount === 1) {
          req.addEventListener("success", () => {
            firstDb = req.result;
            const origClose = firstDb.close.bind(firstDb);
            firstDbCloseSpy = vi.fn<() => void>(() => {
              origClose();
            });
            firstDb.close = firstDbCloseSpy;
          });
        }
        return req;
      },
      deleteDatabase: (name: string) => realFactory.deleteDatabase(name),
      cmp: (a: unknown, b: unknown) => realFactory.cmp(a, b),
      databases: () => realFactory.databases(),
    };

    const vcBackend = createIndexedDbBackend({ factory: vcFactory });
    expect((await vcBackend.load("board")).ok).toBe(true);
    expect(openCount).toBe(1);
    (firstDb as IDBDatabase | null)?.onversionchange?.(
      new Event("versionchange") as IDBVersionChangeEvent,
    );
    expect(firstDbCloseSpy).toHaveBeenCalledTimes(1);
    const lateListener = vi.fn();
    vcBackend.onVersionChange?.(lateListener);
    expect(lateListener).toHaveBeenCalledTimes(1);
    expect(await vcBackend.load("board")).toMatchObject({
      ok: false,
      problem: { code: "UNAVAILABLE" },
    });
    expect(openCount).toBe(1);
  });

  it("TASK-46: a v1 writer yields its browser lock to v2, which keeps its data", async () => {
    const factory = new IDBFactory();
    const legacy = await createVersionOne(factory);
    expect(legacy.objectStoreNames.contains("txnDrafts")).toBe(false);
    legacy.close();
    let locked = false;
    const ownership: TabOwnership = {
      claim: () => {
        if (locked) return Promise.resolve(null);
        locked = true;
        return Promise.resolve({
          release: () => {
            locked = false;
          },
        });
      },
    };
    const options = { ownership, clock: fakeClock().clock, rules: makeRules(), actorId: "owner" };
    const oldBackend = createIndexedDbBackend({
      factory: factoryWithOpen(factory, (name) => factory.open(name, 1)),
    });
    const old = unwrap(
      await createLocalAdapter({
        ...options,
        backend: oldBackend,
        tabId: "old",
      }).open({ boardId: "board" }),
    );
    expect(old.status()).toEqual({ kind: "local", durable: true });
    await initBoard(old);
    unwrap(await unwrap(old.submit(setN(42))).settled);
    const before = old.snapshot().scene;
    const status = vi.fn();
    old.subscribeStatus(status);

    const newBackend = createIndexedDbBackend({ factory });
    const next = unwrap(
      await createLocalAdapter({
        ...options,
        backend: newBackend,
        tabId: "new",
      }).open({ boardId: "board" }),
    );
    const versionStatus = { kind: "read-only", reason: "version" };
    expect(old.status()).toEqual(versionStatus);
    expect(status).toHaveBeenCalledWith(versionStatus);
    expect(next.status()).toEqual({ kind: "local", durable: true });
    expect(next.snapshot().scene).toEqual(before);
    const loaded = unwrap(await newBackend.load("board"));
    expect(loaded?.board).toMatchObject({ head: 2, localSeq: 2 });
    expect(loaded?.journal).toHaveLength(2);
    const db = await idbRequest(factory.open(LOCAL_DB_NAME));
    expect(db.version).toBe(2);
    expect(db.objectStoreNames.contains("txnDrafts")).toBe(true);
    db.close();
    unwrap(await unwrap(next.submit(setN(43))).settled);
    const apply = vi.spyOn(oldBackend, "applyTransaction");
    const release = vi.spyOn(oldBackend, "releaseLease");
    expect(old.submit(setN(99))).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
    expect(apply).not.toHaveBeenCalled();
    await old.close();
    expect(release).not.toHaveBeenCalled();
    await next.close();
  });

  it("TASK-46: a stale renewal result cannot replace the version status", async () => {
    const factory = new IDBFactory();
    const backend = createIndexedDbBackend({ factory });
    const timing = fakeClock();
    const renewal = deferred<Awaited<ReturnType<LocalBackend["renewLease"]>>>();
    const renew = vi.spyOn(backend, "renewLease").mockReturnValue(renewal.promise);
    const old = await openIdb(backend, timing);
    timing.tick();
    expect(renew).toHaveBeenCalledTimes(1);
    const upgraded = await idbRequest(factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION + 1));
    upgraded.close();
    expect(old.status()).toEqual({ kind: "read-only", reason: "version" });
    renewal.resolve({
      ok: false,
      problem: {
        code: "UNAVAILABLE",
        requestId: "board",
        message: "Renewal was aborted",
        retryable: true,
      },
    });
    await flush();
    expect(old.status()).toEqual({ kind: "read-only", reason: "version" });
    timing.tick();
    expect(renew).toHaveBeenCalledTimes(1);
    await old.close();
  });

  it.each(["commit", "abort"] as const)(
    "TASK-46: an in-flight %s settles by its transaction outcome and queued work never starts",
    async (outcome) => {
      const factory = new IDBFactory();
      const opened = deferred<IDBDatabase>();
      const backend = createIndexedDbBackend({
        factory: factoryWithOpen(factory, (name, version) => {
          const request = factory.open(name, version);
          request.addEventListener("success", () => {
            opened.resolve(request.result);
          });
          return request;
        }),
      });
      const session = await openIdb(backend);
      await initBoard(session);
      const db = await opened.promise;
      const started = deferred<undefined>();
      let active: IDBTransaction | undefined;
      let ended: "commit" | "abort" | undefined;
      let endedAtResolution: typeof ended;
      const originalTransaction = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementation((stores, mode, options) => {
        const tx = originalTransaction(stores, mode, options);
        if (mode === "readwrite" && !active) {
          active = tx;
          tx.addEventListener("complete", () => {
            ended = "commit";
          });
          tx.addEventListener("abort", () => {
            ended = "abort";
          });
          started.resolve(undefined);
        }
        return tx;
      });

      const applied = deferred<undefined>();
      const publish = deferred<undefined>();
      const originalApply = backend.applyTransaction.bind(backend);
      const apply = vi
        .spyOn(backend, "applyTransaction")
        .mockImplementation(async (write, claim) => {
          const result = await originalApply(write, claim);
          endedAtResolution = ended;
          applied.resolve(undefined);
          await publish.promise;
          return result;
        });
      const first = unwrap(session.submit(setN(7)));
      const second = unwrap(session.submit(setN(8)));
      await started.promise;
      let settled = false;
      void first.settled.then(() => {
        settled = true;
      });
      if (outcome === "abort") {
        db.addEventListener(
          "versionchange",
          () => {
            active?.abort();
          },
          { once: true },
        );
      }
      const upgraded = await idbRequest(factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION + 1));
      await applied.promise;
      expect(endedAtResolution).toBe(outcome);
      expect(settled).toBe(false);
      expect(session.status()).toEqual({ kind: "read-only", reason: "version" });
      publish.resolve(undefined);
      if (outcome === "commit") {
        expect(unwrap(await first.settled).seq).toBe(2);
      } else {
        expect(await first.settled).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
      }
      expect(await second.settled).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
      expect(apply).toHaveBeenCalledTimes(1);
      const stored: unknown = await idbRequest(
        upgraded.transaction("nodes").objectStore("nodes").get(["board", "a"]),
      );
      const props = outcome === "commit" ? { n: 7 } : {};
      expect(stored).toHaveProperty("props", props);
      const committedSeq = outcome === "commit" ? 2 : 1;
      const inspection = upgraded.transaction(["boards", "journal"]);
      const [boardRecord, journalRecords] = await Promise.all([
        idbRequest<unknown>(inspection.objectStore("boards").get(["board"])),
        idbRequest<unknown[]>(inspection.objectStore("journal").getAll()),
      ]);
      expect(boardRecord).toMatchObject({ head: committedSeq, localSeq: committedSeq });
      expect(journalRecords).toHaveLength(committedSeq);
      expect(session.snapshot().seq).toBe(committedSeq);
      expect(session.snapshot().scene.nodes.find((node) => node.id === "a")?.props).toEqual(props);
      upgraded.close();
      await session.close();
    },
  );

  it.each(["released", "timed out"] as const)(
    "TASK-46: a blocked open is %s without masking the result or leaving a late upgrade",
    async (outcome) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const factory = new IDBFactory();
      const legacy = await createVersionOne(factory);
      try {
        const blocked = deferred<undefined>();
        const requestFinished = deferred<undefined>();
        const backend = createIndexedDbBackend({
          factory: factoryWithOpen(factory, (name, version) => {
            const request = factory.open(name, version);
            request.addEventListener("blocked", () => {
              blocked.resolve(undefined);
            });
            request.addEventListener("success", () => {
              requestFinished.resolve(undefined);
            });
            request.addEventListener("error", () => {
              requestFinished.resolve(undefined);
            });
            return request;
          }),
        });
        const adapter = createLocalAdapter({
          backend,
          rules: makeRules(),
          clock: fakeClock().clock,
          actorId: "owner",
          tabId: "new",
        });
        const pending = adapter.open({ boardId: "board" });
        let settled = false;
        void pending.then(() => {
          settled = true;
        });
        await blocked.promise;
        await vi.advanceTimersByTimeAsync(4_999);
        expect(settled).toBe(false);
        if (outcome === "released") {
          legacy.close();
          const next = unwrap(await pending);
          expect(next.status()).toEqual({ kind: "local", durable: true });
          await next.close();
        } else {
          await vi.advanceTimersByTimeAsync(1);
          const result = await pending;
          expect(result).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
          if (!result.ok) expect(result.problem.message).toContain("older version");
          let retry: Awaited<typeof pending> | undefined;
          void adapter.open({ boardId: "board" }).then((result) => {
            retry = result;
          });
          await vi.advanceTimersByTimeAsync(5_000);
          expect(retry).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
          legacy.close();
          await requestFinished.promise;
          const db = await idbRequest(factory.open(LOCAL_DB_NAME));
          expect(db.version).toBe(1);
          expect(db.objectStoreNames.contains("txnDrafts")).toBe(false);
          db.close();
          expect((await backend.load("board")).ok).toBe(true);
        }
      } finally {
        legacy.close();
        vi.useRealTimers();
      }
    },
  );

  it("TASK-46: downgrade (database at version > LOCAL_DB_VERSION) fails with INCOMPATIBLE_VERSION and preserves data", async () => {
    const factory = new IDBFactory();
    await new Promise<void>((resolve, reject) => {
      const req = factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION + 2);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("boards", { keyPath: ["boardId"] });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(["boards"], "readwrite");
        tx.objectStore("boards").put({
          boardId: "future-board",
          title: "Future",
          localSeq: 1,
          head: 1,
          pluginVersions: {},
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error("Transaction error"));
        };
      };
      req.onerror = () => {
        reject(req.error ?? new Error("Open error"));
      };
    });

    const backend = createIndexedDbBackend({ factory });
    const adapter = createLocalAdapter({
      backend,
      rules: makeRules(),
      clock: fakeClock().clock,
      actorId: "a",
      tabId: "tab-old-code",
    });
    const res = await adapter.open({ boardId: "future-board" });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.problem.code).toBe("INCOMPATIBLE_VERSION");

    // Data is still intact at version + 2
    const check = await new Promise<BoardRecord | undefined>((resolve, reject) => {
      const req = factory.open(LOCAL_DB_NAME, LOCAL_DB_VERSION + 2);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(["boards"], "readonly");
        const getReq = tx.objectStore("boards").get(["future-board"]);
        getReq.onsuccess = () => {
          resolve(getReq.result as BoardRecord | undefined);
        };
        tx.oncomplete = () => {
          db.close();
        };
        tx.onerror = () => {
          reject(tx.error ?? new Error("Transaction error"));
        };
      };
      req.onerror = () => {
        reject(req.error ?? new Error("Open error"));
      };
    });
    expect(check?.title).toBe("Future");
  });
});

it.each(["applyTransaction", "takeLease", "renewLease", "releaseLease"] as const)(
  "hard rule 8: %s enters commit after its final write and settles on complete",
  async (path) => {
    const backend = createIndexedDbBackend({ factory: new IDBFactory() });
    const session = await openIdb(backend);
    await initBoard(session);
    const claim = { boardId: "lease-test", tabId: "B", token: 1 };
    if (path === "renewLease" || path === "releaseLease") {
      unwrap(await backend.takeLease(claim.boardId, claim.tabId, 1));
    }
    const queued = deferred<IDBTransaction>();
    const original: TypedPropertyDescriptor<IDBObjectStore["put"]> | undefined =
      Object.getOwnPropertyDescriptor(IDBObjectStore.prototype, "put");
    if (!original?.value) throw new Error("Missing object store put");
    const put = original.value;
    const storeName = path === "applyTransaction" ? "nodes" : "leases";
    let complete = false;
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
      this: IDBObjectStore,
      value: unknown,
      key?: IDBValidKey,
    ) {
      const request = put.call(this, value, key);
      if (this.name === storeName) {
        this.transaction.addEventListener("complete", () => {
          complete = true;
        });
        queued.resolve(this.transaction);
      }
      return request;
    });
    try {
      const write =
        path === "applyTransaction"
          ? unwrap(session.submit(setN(7))).settled
          : path === "takeLease"
            ? backend.takeLease(claim.boardId, claim.tabId, 1)
            : path === "renewLease"
              ? backend.renewLease(claim, 2)
              : backend.releaseLease(claim);
      const tx = await queued.promise;
      expect(complete).toBe(false);
      expect(() => {
        tx.abort();
      }).toThrow(expect.objectContaining({ name: "InvalidStateError" }));
      const result = await write;
      if (path !== "releaseLease") expect(result).toMatchObject({ ok: true });
      expect(complete).toBe(true);
    } finally {
      spy.mockRestore();
      await session.close();
    }
  },
);

it("hard rule 8: Undo and Redo persist journal markUndone and clearUndone in their board transaction", async () => {
  const backend = createIndexedDbBackend({ factory: new IDBFactory() });
  const session = await openIdb(backend);
  try {
    await initBoard(session);
    const edit = unwrap(session.submit(setN(7)));
    unwrap(await edit.settled);
    const undo = unwrap(session.submit([{ op: "history.undo", txnId: edit.txnId }]));
    unwrap(await undo.settled);
    const load = () => backend.load(session.boardId).then(unwrap);
    const undone = await load();
    expect(undone?.journal.find((row) => row.txnId === edit.txnId)?.undoneBy).toBe(undo.txnId);
    expect(undone?.scene.nodes.find((n) => n.id === "a")?.props).not.toHaveProperty("n");
    const redo = unwrap(session.submit([{ op: "history.redo", txnId: edit.txnId }]));
    unwrap(await redo.settled);
    const redone = await load();
    expect(redone?.journal.find((row) => row.txnId === edit.txnId)).not.toHaveProperty("undoneBy");
    expect(redone?.scene.nodes.find((n) => n.id === "a")?.props).toHaveProperty("n", 7);
  } finally {
    await session.close();
  }
});
