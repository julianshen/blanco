import { describe, expect, it } from "vitest";
import { defineAdapterContract } from "@blanco/session";
import type { Session } from "@blanco/session";
import { canonicalJson } from "@blanco/model";
import type { Op, Result, Scene, SceneNode } from "@blanco/model";
import { createRuleSet } from "@blanco/rules";
import type { ShapeDefinition } from "@blanco/rules";
import { createLocalAdapter } from "./adapter";
import { createMemoryBackend } from "./memory-backend";
import type { LocalBackend, LocalClock } from "./backend";
import { LEASE } from "./store";

function value<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}
function node(id: string): SceneNode {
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
    nodes: [node("a"), node("b")],
    edges: [],
    assets: [],
  };
}
function rules() {
  const shape: ShapeDefinition = {
    type: "test.card",
    v: 1,
    defaults: () => node("a"),
    validate: () => [],
    migrateOne: (n, from) => ({ ok: true, value: { ...n, v: from + 1 } }),
    geometry: { bounds: (n) => n.pose, hitTest: () => true, ports: () => [] },
    accessibleName: (n) => n.id,
    fieldAccess: (path) => (path[0] === "secret" ? "command-only" : "writable"),
  };
  return value(
    createRuleSet({
      shapes: [shape],
      rules: [
        {
          pluginId: "test",
          version: "1",
          authorizeAndExpand: (ctx, command) => {
            if (command === "test.clear")
              return {
                ok: true,
                value: { ops: [], privateWrites: [{ key: "counter", value: null }], warnings: [] },
              };
            const prior = ctx.readPrivate("counter"),
              n = (typeof prior === "number" ? prior : 0) + 1;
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
  let now = 0;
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
    count: () => callbacks.size,
  };
}
function adapter(backend: LocalBackend, time = fakeClock(), tabId = "A") {
  return createLocalAdapter({
    backend,
    clock: time.clock,
    actorId: "owner",
    tabId,
    rules: rules(),
  });
}
async function open(backend: LocalBackend, time = fakeClock(), tabId = "A", boardId = "board") {
  return value(await adapter(backend, time, tabId).open({ boardId }));
}
async function initialize(session: Session, input = seed()) {
  const receipt = value(session.submit(input.nodes.map((n) => ({ op: "node.add", node: n }))));
  value(await receipt.settled);
}
function set(n: number): Op[] {
  return [{ op: "field.set", target: "node", id: "a", path: ["n"], value: n }];
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
async function flush() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

defineAdapterContract(
  "local memory adapter",
  {
    seed,
    open: async (input) => {
      const session = await open(createMemoryBackend());
      await initialize(session, input);
      return session;
    },
    validChange: () => ({
      ops: set(1),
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

it("hard rule 8: held writes are volatile with no advanced sequence until commit", async () => {
  const memory = createMemoryBackend();
  const gate = deferred<undefined>();
  let held = false;
  const backend: LocalBackend = {
    ...memory,
    applyTransaction: async (write, lease) => {
      if (held) await gate.promise;
      return memory.applyTransaction(write, lease);
    },
  };
  const session = await open(backend);
  await initialize(session);
  held = true;
  const seq = session.snapshot().seq;
  const receipt = value(session.submit(set(1)));
  expect(receipt.local).toBe("volatile");
  expect(session.status()).toEqual({ kind: "local", durable: false });
  expect(session.snapshot().seq).toBe(seq);
  expect(session.snapshot().pendingIds).toEqual([receipt.txnId]);
  gate.resolve(undefined);
  value(await receipt.settled);
  expect(session.snapshot().seq).toBe(seq + 1);
  expect(session.status()).toEqual({ kind: "local", durable: true });
  await session.close();
});
it("arch p12: second write failure rolls back the pending suffix once and preserves the first commit", async () => {
  let writes = 0,
    failing = false;
  const memory = createMemoryBackend({
    fail: (group) => (group === "applyTransaction" && failing && ++writes === 2 ? "QUOTA" : null),
  });
  const session = await open(memory);
  await initialize(session);
  failing = true;
  const corrections: string[][] = [];
  session.subscribe((change) => {
    expect(change).not.toHaveProperty("attribution");
    if (change.source === "correction") corrections.push([...change.affected]);
  });
  const first = value(session.submit(set(1))),
    second = value(session.submit(set(2))),
    third = value(session.submit(set(3)));
  value(await first.settled);
  for (const receipt of [second, third]) {
    const result = await receipt.settled;
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problem.code).toBe("QUOTA");
  }
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(1);
  expect(corrections).toEqual([["a"]]);
  expect(session.snapshot().pendingIds).toEqual([]);
  await session.close();
  const reopened = await open(memory);
  expect(reopened.snapshot().scene.nodes[0]?.props["n"]).toBe(1);
  await reopened.close();
});
it("arch p12: live lease prevents a second writer and expired takeover fences the first", async () => {
  const memory = createMemoryBackend(),
    time = fakeClock();
  const a = await open(memory, time, "A");
  await initialize(a);
  const readonly = await open(memory, time, "B");
  expect(readonly.status()).toEqual({ kind: "read-only", reason: "lease" });
  const denied = readonly.submit(set(9));
  expect(denied.ok).toBe(false);
  if (!denied.ok) expect(denied.problem.code).toBe("PERMISSION_DENIED");
  await readonly.close();
  time.advance(LEASE.expiresAfter + 1);
  const b = await open(memory, time, "B");
  const old = value(a.submit(set(1)));
  expect((await old.settled).ok).toBe(false);
  expect(a.snapshot().scene.nodes[0]?.props["n"]).toBeUndefined();
  expect(a.status()).toEqual({ kind: "read-only", reason: "lease" });
  value(await value(b.submit(set(2))).settled);
  await a.close();
  await b.close();
  expect(time.count()).toBe(0);
});
it("hard rule 9: same id returns original receipt and reopened journal prevents id reuse", async () => {
  const memory = createMemoryBackend();
  let session = await open(memory);
  await initialize(session);
  const original = value(session.submit(set(1), { txnId: "stable" }));
  expect(value(session.submit(set(1), { txnId: "stable" }))).toBe(original);
  value(await original.settled);
  const seq = session.snapshot().seq;
  await session.close();
  session = await open(memory);
  const retry = value(session.submit(set(1), { txnId: "stable" }));
  expect(value(await retry.settled).seq).toBe(seq);
  const reuse = session.submit(set(2), { txnId: "stable" });
  expect(reuse.ok).toBe(false);
  if (!reuse.ok) expect(reuse.problem.code).toBe("ID_REUSE");
  expect(session.snapshot().seq).toBe(seq);
  await session.close();
});
it("D-05: text bindings share anchors and replaced interior anchors become invalid", async () => {
  const session = await open(createMemoryBackend());
  await initialize(session);
  const a = session.text({ nodeId: "a", field: "title" }),
    b = session.text({ nodeId: "a", field: "title" });
  const after = b.anchorAt(5),
    inside = b.anchorAt(2);
  const receipt = value(a.replace(a.anchorAt(1), a.anchorAt(4), "X"));
  value(await receipt.settled);
  expect(b.read()).toBe("aXef");
  expect(b.indexOf(after)).toBe(3);
  expect(b.indexOf(inside)).toBeNull();
  a.release();
  a.release();
  b.release();
  await session.close();
});
it("D-05: separate boards have independent scenes, subscriptions and leases", async () => {
  const memory = createMemoryBackend();
  const a = await open(memory, fakeClock(), "A", "one"),
    b = await open(memory, fakeClock(), "A", "two");
  await initialize(a);
  await initialize(b);
  const before = canonicalJson(b.snapshot().scene);
  let events = 0;
  b.subscribe(() => {
    events++;
  });
  value(await value(a.submit(set(8))).settled);
  expect(canonicalJson(b.snapshot().scene)).toBe(before);
  expect(events).toBe(0);
  await a.close();
  value(await value(b.submit(set(9))).settled);
  await b.close();
});
it("arch p8: close drains writes, is idempotent and normalizes close-time failure to UNAVAILABLE", async () => {
  const memory = createMemoryBackend();
  const gate = deferred<undefined>();
  let fail = false;
  const backend: LocalBackend = {
    ...memory,
    applyTransaction: async (write, lease) => {
      if (!fail) return memory.applyTransaction(write, lease);
      await gate.promise;
      return {
        ok: false,
        problem: { code: "QUOTA", message: "full", requestId: "write", retryable: false },
      };
    },
  };
  const time = fakeClock(),
    session = await open(backend, time);
  await initialize(session);
  fail = true;
  const receipt = value(session.submit(set(1)));
  const closed = session.close();
  gate.resolve(undefined);
  const settled = await receipt.settled;
  expect(settled.ok).toBe(false);
  if (!settled.ok) expect(settled.problem.code).toBe("UNAVAILABLE");
  await closed;
  await session.close();
  expect(session.status()).toEqual({ kind: "closed" });
  expect(time.count()).toBe(0);
});

it("arch p12: staged private state rolls back with public state and committed private state reopens", async () => {
  let fail = false;
  const backend = createMemoryBackend({
    fail: (group) => (fail && group === "applyTransaction" ? "QUOTA" : null),
  });
  let session = await open(backend);
  await initialize(session);
  const command: Op[] = [{ op: "domain.run", command: "test.bump", input: {} }];
  value(await value(session.submit(command, { txnId: "bump1" })).settled);
  fail = true;
  const lost = value(session.submit(command, { txnId: "lost" }));
  expect((await lost.settled).ok).toBe(false);
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(1);
  expect(value(session.submit(command, { txnId: "lost" }))).toBe(lost);
  fail = false;
  value(await value(session.submit(command, { txnId: "bump2" })).settled);
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(2);
  await session.close();
  session = await open(backend);
  value(await value(session.submit(command, { txnId: "bump1" })).settled);
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(2);
  value(await value(session.submit(command)).settled);
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(3);
  await session.close();
});
it("hard rule 9: op digest ignores object key order, retains array order and caches synchronous rejection", async () => {
  const session = await open(createMemoryBackend());
  await initialize(session);
  const first = value(
    session.submit(
      [{ op: "field.set", target: "node", id: "a", path: ["json"], value: { z: [1, 2], a: 3 } }],
      { txnId: "canonical" },
    ),
  );
  const retry = session.submit(
    [{ value: { a: 3, z: [1, 2] }, path: ["json"], id: "a", target: "node", op: "field.set" }],
    { txnId: "canonical" },
  );
  expect(value(retry)).toBe(first);
  const changed = session.submit(
    [{ op: "field.set", target: "node", id: "a", path: ["json"], value: { a: 3, z: [2, 1] } }],
    { txnId: "canonical" },
  );
  expect(changed.ok).toBe(false);
  if (!changed.ok) expect(changed.problem.code).toBe("ID_REUSE");
  const denied: Op[] = [{ op: "field.set", target: "node", id: "a", path: ["secret"], value: 1 }];
  const rejection = session.submit(denied, { txnId: "denied" });
  expect(session.submit(denied, { txnId: "denied" })).toBe(rejection);
  const changedRejected = session.submit(set(8), { txnId: "denied" });
  expect(changedRejected.ok).toBe(false);
  if (!changedRejected.ok) expect(changedRejected.problem.code).toBe("ID_REUSE");
  await session.close();
});
it("arch p12: renewal keeps the lease live and stale release cannot release a takeover", async () => {
  const backend = createMemoryBackend(),
    time = fakeClock();
  const a = await open(backend, time, "A");
  time.advance(LEASE.renewEvery);
  time.tick();
  await flush();
  time.advance(LEASE.expiresAfter - LEASE.renewEvery - 1);
  const b = await open(backend, time, "B");
  expect(b.status()).toEqual({ kind: "read-only", reason: "lease" });
  await b.close();
  time.advance(LEASE.expiresAfter + 1);
  const c = await open(backend, time, "C");
  await a.close();
  const d = await open(backend, time, "D");
  expect(d.status()).toEqual({ kind: "read-only", reason: "lease" });
  await c.close();
  await d.close();
  expect(time.count()).toBe(0);
});
it("arch p12: failed load releases its lease and backend instances are independent", async () => {
  let fail = true;
  const backend = createMemoryBackend({
    fail: (group) => (fail && group === "load" ? "QUOTA" : null),
  });
  const result = await adapter(backend).open({ boardId: "board" });
  expect(result.ok).toBe(false);
  fail = false;
  const session = await open(backend);
  expect(session.status().kind).toBe("local");
  await initialize(session);
  const other = await open(createMemoryBackend());
  expect(other.snapshot().scene.nodes).toEqual([]);
  await session.close();
  await other.close();
});
it("arch p8: non-target history and missing assets fail with assets capability declared", async () => {
  const session = await open(createMemoryBackend());
  await initialize(session);
  expect(session.capabilities).toEqual(["history", "export", "assets"]);
  const undo = session.submit([{ op: "history.undo", txnId: "x" }]);
  expect(undo.ok).toBe(false);
  if (!undo.ok) expect(undo.problem.code).toBe("RULE_VIOLATION");
  const asset = await session.assets.retry("x");
  expect(asset.ok).toBe(false);
  if (!asset.ok) expect(asset.problem.code).toBe("NOT_FOUND");
  expect(session.assets.status("x")).toBe("unavailable");
  await session.close();
});
it("arch p8: binding correction notifications restore text after write failure", async () => {
  let fail = false;
  const session = await open(
    createMemoryBackend({
      fail: (group) => (fail && group === "applyTransaction" ? "QUOTA" : null),
    }),
  );
  await initialize(session);
  const binding = session.text({ nodeId: "a", field: "title" }),
    events: string[] = [];
  const stop = binding.subscribe((text, source) => {
    events.push(`${source}:${text}`);
  });
  fail = true;
  const receipt = value(binding.replace(binding.anchorAt(0), binding.anchorAt(6), "new"));
  await receipt.settled;
  expect(binding.read()).toBe("abcdef");
  expect(events).toEqual(["local:new", "correction:abcdef"]);
  stop();
  stop();
  binding.release();
  await session.close();
});

it("arch p12: approved journal and private-state records persist atomically and null deletes records", async () => {
  let fail = false;
  const backend = createMemoryBackend({
    fail: (group) => (fail && group === "applyTransaction" ? "QUOTA" : null),
  });
  let session = await open(backend);
  await initialize(session);
  const submitted: Op[] = [{ op: "domain.run", command: "test.bump", input: {} }];
  value(await value(session.submit(submitted, { txnId: "record" })).settled);
  const loaded = value(await backend.load("board"));
  expect(loaded?.privateState).toEqual([{ boardId: "board", key: "counter", value: 1 }]);
  const record = loaded?.journal.find((entry) => entry.txnId === "record");
  expect(record?.submitted).toEqual(submitted);
  expect(record?.ops[0]?.op).toBe("field.set");
  expect(Object.keys(record ?? {})).not.toContain("submittedOps");
  expect(Object.keys(record ?? {})).not.toContain("affected");
  expect(Object.keys(record ?? {})).not.toContain("removed");
  fail = true;
  const clear: Op[] = [{ op: "domain.run", command: "test.clear", input: {} }];
  expect((await value(session.submit(clear)).settled).ok).toBe(false);
  expect(value(await backend.load("board"))?.privateState).toEqual(loaded?.privateState);
  fail = false;
  value(await value(session.submit(clear)).settled);
  expect(value(await backend.load("board"))?.privateState).toEqual([]);
  await session.close();
  session = await open(backend);
  value(await value(session.submit(submitted)).settled);
  expect(session.snapshot().scene.nodes[0]?.props["n"]).toBe(1);
  await session.close();
});

it("arch p12: reopen derives receipt affected ids and tombstones from standard journal ops", async () => {
  const backend = createMemoryBackend();
  let session = await open(backend);
  await initialize(session);
  const ops: Op[] = [{ op: "node.remove", id: "a" }];
  value(await value(session.submit(ops, { txnId: "delete" })).settled);
  await session.close();
  session = await open(backend);
  expect(value(session.submit(ops, { txnId: "delete" })).affected).toEqual(["a"]);
  const resurrect = session.submit([{ op: "node.add", node: node("a") }]);
  expect(resurrect.ok).toBe(false);
  if (!resurrect.ok) expect(resurrect.problem.code).toBe("DELETED");
  await session.close();
});

it.each(["saved", "failed"] as const)(
  "R7-B: local reload waits for the write (%s), fences, and releases on abort",
  async (outcome) => {
    const memory = createMemoryBackend({
      fail: (group) =>
        held && group === "applyTransaction" && outcome === "failed" ? "QUOTA" : null,
    });
    const gate = deferred<undefined>();
    let held = false;
    const session = await open({
      ...memory,
      async applyTransaction(write, lease) {
        if (held) await gate.promise;
        return memory.applyTransaction(write, lease);
      },
    });
    await initialize(session);
    held = true;
    const receipt = value(session.submit(set(5)));
    const controller = new AbortController();
    let finished = false;
    const saving = session.prepareReload!(controller.signal).then((r) => {
      finished = true;
      return r;
    });
    await flush();
    expect(finished).toBe(false);
    expect(session.submit(set(6)).ok).toBe(false);
    gate.resolve(undefined);
    expect((await receipt.settled).ok).toBe(outcome === "saved");
    expect((await saving).ok).toBe(outcome === "saved");
    controller.abort();
    held = false;
    value(await value(session.submit(set(7))).settled);
    if (outcome === "failed")
      expect((await session.prepareReload!(new AbortController().signal)).ok).toBe(false);
    await session.close();
  },
);
