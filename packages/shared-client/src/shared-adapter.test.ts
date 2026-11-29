import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  LIMITS,
  type Op,
  type Result,
  type Scene,
  type SceneNode,
  type ServerFrame,
} from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import { defineAdapterContract, type Receipt, type Session } from "@blanco/session";
import { createSharedAdapter } from "./index";
import { createAuthority, type Authority } from "./testing/authority";

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem.message);
  return result.value;
}

const rules = must(createRuleSet({ shapes: coreShapes, rules: [coreRules] }));
const rect = coreShapes.find(({ type }) => type === "core.rect");
if (!rect) throw new Error("Missing core rectangle");
const defaults = rect.defaults();

function node(id: string, order = "h"): SceneNode {
  return { ...defaults, id, order, type: "core.rect", v: 1, parentId: null, assetIds: [] };
}

function seed(): Scene {
  return {
    format: "blanco",
    version: 1,
    id: "room",
    title: "Room",
    nodes: [node("card"), node("other", "a")],
    edges: [],
    assets: [],
  };
}

const at = { nodeId: "card", field: "label" };
const add = (id: string): Op => ({ op: "node.add", node: node(id, "s") });
const remove = (id: string): Op => ({ op: "node.remove", id });
const place = (id: string, x: number): Op => ({
  op: "node.place",
  id,
  parentId: null,
  order: "h",
  pose: { ...defaults.pose, x },
});

function setup(scene = seed()): Authority {
  return createAuthority(scene, rules);
}

async function open(h: Authority, actor = "a"): Promise<Session> {
  return must(await createSharedAdapter(h.options(actor)).open({ boardId: "room" }));
}

async function pair(h: Authority): Promise<readonly [Session, Session]> {
  const a = await open(h),
    b = await open(h, "b");
  await h.flush();
  expect(a.status().kind).toBe("online");
  expect(b.status().kind).toBe("online");
  return [a, b];
}

const has = (session: Session, id: string): boolean =>
  session.snapshot().scene.nodes.some((n) => n.id === id);
function outcome(receipt: Receipt): Promise<string> {
  return receipt.settled.then((result) => (result.ok ? result.value.outcome : result.problem.code));
}

const harnesses = new WeakMap<Session, Authority>();
defineAdapterContract(
  "phase 1 shared adapter",
  {
    seed,
    async open(scene) {
      const h = setup(scene);
      const a = await open(h);
      await h.flush();
      harnesses.set(a, h);
      return a;
    },
    validChange: () => ({
      ops: [place("card", 123)],
      applied: (scene) => scene.nodes.some((n) => n.id === "card" && n.pose.x === 123),
    }),
    rejectedOps: () => [remove("missing")],
    textAddress: () => at,
    async settle(session) {
      const h = harnesses.get(session);
      if (!h) throw new Error("Missing authority");
      await h.flush();
    },
  },
  { describe, it, expect },
);

it("R-18 item 4: reset checkpoint alone does not enter online before ready", async () => {
  const h = setup();
  const a = await open(h);
  expect(h.hellos[0]).toMatchObject({ epoch: 0, since: 0, protocol: 1 });
  expect(a.status().kind).toBe("opening");
  const ready = h.take((f) => f.t === "ready");
  await h.flush();
  expect(a.snapshot().epoch).toBe(1);
  expect(a.status().kind).toBe("opening");
  ready.deliver();
  expect(a.status()).toEqual({ kind: "online", pending: 0 });
  await a.close();
});

it.each(["ack", "commit"] as const)(
  "arch p14: %s first cannot settle alone, later delivery converges",
  async (first) => {
    const h = setup();
    const a = await open(h);
    await h.flush();
    const r = must(a.submit([add("new")], { txnId: "one" }));
    let settled = false;
    void r.settled.then(() => {
      settled = true;
    });
    expect(r.local).toBe("volatile");
    expect(has(a, "new")).toBe(true);
    h.take((f) => f.t === first).deliver();
    await Promise.resolve();
    expect(settled).toBe(false);
    expect(a.status()).toEqual({ kind: "online", pending: 1 });
    await h.flush();
    expect(await outcome(r)).toBe("applied");
    expect(canonicalJson(a.snapshot().scene)).toBe(canonicalJson(h.scene()));
    expect(a.snapshot().pendingIds).toEqual([]);
    await a.close();
  },
);

it("TR-46 failure 1: lost ack after own commit retries the identical transaction with a fresh ticket", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const r = must(a.submit([add("once")], { txnId: "same" }));
  h.take((f) => f.t === "ack");
  await h.flush();
  expect(a.snapshot().seq).toBe(1);
  expect(a.snapshot().pendingIds).toEqual([]);
  h.disconnect("a");
  expect(a.status()).toEqual({ kind: "offline", pending: 1 });
  await h.reconnect();
  expect(await outcome(r)).toBe("applied");
  expect(h.sent.map(({ txn }) => txn)).toEqual([h.sent[0]?.txn, h.sent[0]?.txn]);
  expect(new Set(h.hellos.map(({ ticket }) => ticket)).size).toBe(2);
  expect(h.hellos[1]).toMatchObject({ epoch: 1, since: 1 });
  expect(h.accepted).toHaveLength(1);
  await a.close();
});

it("arch p14: a final reject drafts its chain and preserves unrelated work", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  h.deny("first");
  const first = must(a.submit([add("first-node")], { txnId: "first", description: "First" }));
  const dependent = must(
    a.submit([add("dependent-node")], { txnId: "dependent", dependsOn: ["first"] }),
  );
  const last = must(a.submit([add("unrelated")], { txnId: "unrelated" }));
  const notices: string[][] = [];
  const drafts = a.drafts;
  if (!drafts) throw new Error("Missing draft port");
  const unsubscribe = drafts.subscribe((items) => {
    notices.push(items.map(({ id }) => id));
  });
  await h.flush();
  expect(await outcome(first)).toBe("RULE_VIOLATION");
  expect(await outcome(dependent)).toBe("RULE_VIOLATION");
  expect(await outcome(last)).toBe("applied");
  expect(drafts.list()).toMatchObject([
    { id: "first", affected: ["first-node"], description: "First" },
    { id: "dependent" },
  ]);
  expect(has(a, "unrelated")).toBe(true);
  expect(has(a, "dependent-node")).toBe(false);
  drafts.discard("first");
  unsubscribe();
  unsubscribe();
  drafts.discard("dependent");
  expect(notices.at(-1)).toEqual(["dependent"]);
  expect(drafts.list()).toEqual([]);
  await a.close();
});

it("TR-46 failure 3: a deleted object drops the speculative text and keeps the submitted copy", async () => {
  const h = setup();
  const [a, b] = await pair(h);
  const text = a.text(at);
  h.disconnect("a");
  const r = must(text.replace(text.anchorAt(0), text.anchorAt(text.read().length), "copy this"));
  expect(text.read()).toBe("copy this");
  expect(must(b.submit([remove("card")])).local).toBe("volatile");
  await h.flush();
  await h.reconnect();
  expect(await outcome(r)).toBe("DELETED");
  expect(has(a, "card")).toBe(false);
  expect(h.sent.filter(({ actor }) => actor === "a")).toHaveLength(0);
  expect(a.drafts?.list()).toMatchObject([
    { problem: { code: "DELETED" }, texts: [{ at, text: "copy this" }] },
  ]);
  text.release();
  await a.close();
  await b.close();
});

it("R-18 item 3: epoch barrier isolates outstanding work and invalidates old text anchors", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const binding = a.text(at);
  const from = binding.anchorAt(0);
  h.disconnect("a");
  const receipt = must(binding.replace(from, from, "old epoch"));
  h.restore({ ...seed(), title: "Restored" });
  await h.reconnect();
  expect(await outcome(receipt)).toBe("STALE_EPOCH");
  expect(a.drafts?.list()).toMatchObject([{ epoch: 1, texts: [{ at, text: "old epoch" }] }]);
  expect(binding.indexOf(from)).toBeNull();
  expect(h.sent).toHaveLength(0);
  expect(a.snapshot()).toMatchObject({
    epoch: 2,
    seq: 0,
    scene: { title: "Restored" },
    pendingIds: [],
  });
  expect(a.status()).toEqual({ kind: "online", pending: 0 });
  await a.close();
});

it("R-18 item 4: reset buffers reordered commits; a superseded checkpoint cannot overwrite an epoch", async () => {
  const h = setup();
  h.holdCheckpoints();
  const a = await open(h);
  await h.flush();
  expect(a.status().kind).toBe("opening");
  h.restore({ ...seed(), title: "New epoch" });
  h.remote([add("one")]);
  h.remote([add("two")]);
  h.take((f) => f.t === "commit" && f.seq === 2).deliver();
  await h.flush();
  h.releaseCheckpoint(2);
  await h.flush();
  expect(a.snapshot()).toMatchObject({ epoch: 2, seq: 2 });
  expect(a.status().kind).toBe("online");
  h.releaseCheckpoint(1);
  await h.flush();
  expect(canonicalJson(a.snapshot().scene)).toBe(canonicalJson(h.scene()));
  await a.close();
});

it.each([true, false])(
  "R-18 item 5: frozen checkpoint includes own op, ack already known = %s",
  async (known) => {
    const h = setup();
    const a = await open(h);
    await h.flush();
    const r = must(a.submit([add("one")], { txnId: "one" }));
    h.take((f) => f.t === "commit");
    const ack = h.take((f) => f.t === "ack");
    if (known) ack.deliver();
    h.forceReset();
    h.disconnect("a");
    await h.reconnect();
    expect(await outcome(r)).toBe("applied");
    expect(a.drafts?.list()).toEqual([]);
    expect(h.sent).toHaveLength(known ? 1 : 2);
    expect(h.accepted).toHaveLength(1);
    expect(canonicalJson(a.snapshot().scene)).toBe(canonicalJson(h.scene()));
    await a.close();
  },
);

it("R-13: a live sequence gap reconnects from the contiguous watermark and ignores duplicates", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  h.remote([add("first")]);
  h.remote([add("second")]);
  const second = h.take((f) => f.t === "commit" && f.seq === 2);
  second.deliver();
  second.deliver();
  expect(a.snapshot().seq).toBe(0);
  await h.reconnect();
  expect(a.status().kind).toBe("online");
  expect(a.snapshot().seq).toBe(2);
  expect(canonicalJson(a.snapshot().scene)).toBe(canonicalJson(h.scene()));
  await a.close();
});

it("arch p18: op and UTF-8 frame limits reject before sending", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const large = { ...node("huge"), texts: { label: "界".repeat(200_000) } };
  for (const ops of [
    Array.from({ length: LIMITS.opsPerTransaction + 1 }, (_, i) => add(String(i))),
    [{ op: "node.add", node: large }] as const,
  ]) {
    expect(a.submit(ops)).toMatchObject({ ok: false, problem: { code: "TOO_LARGE" } });
  }
  expect(h.sent).toEqual([]);
  await a.close();
});

it("R-18: 500 deterministic two-client schedules end at the authority's canonical scene", async () => {
  let rng = 0x42a09;
  const next = (max: number): number => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng >>> 8) % max;
  };
  for (let schedule = 0; schedule < 500; schedule++) {
    const h = setup();
    const clients = await pair(h);
    const observers = clients.map((client, i) =>
      client.drafts?.subscribe((drafts) => {
        for (const draft of drafts) h.recordDraft(i === 0 ? "a" : "b", draft.txnId);
      }),
    );
    for (let step = 0; step < 18; step++) {
      const side = next(2),
        a = clients[side] ?? clients[0],
        who = side === 0 ? "a" : "b";
      const id = `s${String(schedule)}-${String(step)}`;
      switch (next(11)) {
        case 0:
        case 1:
        case 2:
          a.submit([add(id)], { txnId: id });
          break;
        case 3:
          h.disconnect(who);
          break;
        case 4:
          h.restore(seed());
          break;
        case 5:
          h.deliverAt(next(Math.max(1, h.queued)), 0);
          break;
        case 6:
          h.deliverAt(next(Math.max(1, h.queued)), 2);
          break;
        case 7:
          h.deliverAt(next(Math.max(1, h.queued)), 1);
          break;
        case 8:
          await h.reconnect();
          break;
        case 9:
          h.remote([add(id)]);
          break;
        case 10:
          h.forceReset();
          break;
      }
    }
    await h.quiesce();
    for (const a of clients) {
      expect(canonicalJson(a.snapshot().scene), `schedule ${String(schedule)}`).toBe(
        canonicalJson(h.scene()),
      );
      expect(a.status()).toEqual({ kind: "online", pending: 0 });
      expect(a.snapshot().pendingIds).toEqual([]);
      await a.close();
    }
    for (const unsub of observers) unsub?.();
    const accepted = h.accepted.map(({ txnId }) => txnId);
    expect(new Set(accepted).size).toBe(accepted.length);
    const expectedIds = h.accepted
      .filter(({ epoch }) => epoch === h.epoch())
      .flatMap(({ ops }) => ops.flatMap((op) => (op.op === "node.add" ? [op.node.id] : [])));
    expect(
      h
        .scene()
        .nodes.map(({ id }) => id)
        .sort(),
    ).toEqual(["card", "other", ...expectedIds].sort());
    expect(h.resentDrafts).toEqual([]);
  }
});

it("recovers a missing commit when an ACK proves the authoritative head is ahead", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const receipt = must(a.submit([add("missing-commit")], { txnId: "needs-prefix" }));
  h.take((frame) => frame.t === "commit");
  await h.flush();
  expect(a.status()).toEqual({ kind: "online", pending: 1 });
  await h.reconnect();
  await h.reconnect();
  expect(await outcome(receipt)).toBe("applied");
  expect(h.sent).toHaveLength(1);
  expect(a.snapshot().seq).toBe(1);
  await a.close();
});

it("a pending offline submission uses the displayed watermark until the reconnect prefix is ready", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  h.disconnect("a");
  h.remote([add("world")]);
  await h.reconnect((frame) => frame.t !== "ready");
  expect(a.snapshot().seq).toBe(0);
  const receipt = must(a.submit([add("mine")], { txnId: "mine" }));
  expect(a.snapshot().seq).toBe(0);
  expect(has(a, "world")).toBe(false);
  await h.flush();
  expect(await outcome(receipt)).toBe("applied");
  expect(h.sent[0]?.txn.baseSeq).toBe(0);
  expect(has(a, "world")).toBe(true);
  await a.close();
});

it("R-18 item 5: receipt discovery holds the whole chain behind an uncertain checkpoint entry", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const root = must(a.submit([add("root")], { txnId: "root" }));
  h.disconnect("a");
  const child = must(a.submit([add("child")], { txnId: "child", dependsOn: ["root"] }));
  const grandchild = must(
    a.submit([add("grandchild")], { txnId: "grandchild", dependsOn: ["child"] }),
  );
  h.forceReset();
  await h.reconnect();
  expect(await Promise.all([root, child, grandchild].map(outcome))).toEqual([
    "applied",
    "applied",
    "applied",
  ]);
  expect(h.sent.map(({ txn }) => txn.id)).toEqual(["root", "root", "child", "grandchild"]);
  expect(a.drafts?.list()).toEqual([]);
  await a.close();
});

it("arch p14: repeated retryable rejects back off and resend one identical transaction", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  h.delayAcceptance("retry", 2);
  const r = must(a.submit([add("eventual")], { txnId: "retry" }));
  await h.flush();
  expect(a.status()).toEqual({ kind: "offline", pending: 1 });
  await h.reconnect();
  expect(a.drafts?.list()).toEqual([]);
  await h.reconnect();
  expect(await outcome(r)).toBe("applied");
  expect(h.scheduled.filter((delay) => delay < 15_000)).toEqual([250, 500]);
  expect(h.sent.map(({ txn }) => txn)).toEqual([h.sent[0]?.txn, h.sent[0]?.txn, h.sent[0]?.txn]);
  expect(h.accepted).toHaveLength(1);
  await a.close();
});

it.each(["//other.test/checkpoint", "/\\other.test/checkpoint"])(
  "arch p18: blocks a network-path checkpoint before calling the HTTP port (%s)",
  async (stateUrl) => {
    const h = setup();
    const options = h.options("a");
    const fetches: string[] = [];
    const a = must(
      await createSharedAdapter({
        ...options,
        transport: {
          connect(url) {
            const conn = options.transport.connect(url);
            return {
              ...conn,
              onMessage: (listener) =>
                conn.onMessage((frame) => {
                  listener(frame.t === "reset" ? { ...frame, stateUrl } : frame);
                }),
            };
          },
        },
        fetchState(url, signal) {
          fetches.push(url);
          return options.fetchState(url, signal);
        },
      }).open({ boardId: "room" }),
    );
    await h.flush();
    expect(fetches).toEqual([]);
    expect(a.status()).toEqual({ kind: "closed" });
  },
);

it("R-18 item 4: rejects a checkpoint whose scene does not match its digest", async () => {
  const h = setup();
  const options = h.options("a");
  let corrupt = true;
  const adapter = createSharedAdapter({
    ...options,
    async fetchState(url, signal) {
      const fetched = await options.fetchState(url, signal);
      if (!fetched.ok || !corrupt) return fetched;
      return {
        ok: true,
        value: { ...fetched.value, scene: { ...fetched.value.scene, title: "Wrong" } },
      };
    },
  });
  const a = must(await adapter.open({ boardId: "room" }));
  const statuses: string[] = [];
  a.subscribeStatus(({ kind }) => {
    statuses.push(kind);
  });
  await h.flush();
  expect(statuses).not.toContain("online");
  expect(a.snapshot().epoch).toBe(0);
  corrupt = false;
  await h.reconnect();
  expect(a.status().kind).toBe("online");
  expect(a.snapshot().scene.title).toBe("Room");
  await a.close();
});

it("arch p13: an overflowing catch-up buffer requests a checkpoint instead of repeating the same prefix", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  h.disconnect("a");
  for (let seq = 0; seq < 1025; seq++) h.remote([]);
  await h.reconnect();
  expect(a.status()).toEqual({ kind: "offline", pending: 0 });
  await h.reconnect();
  expect(h.hellos.at(-1)).toMatchObject({ epoch: 0, since: 0 });
  expect(a.snapshot().seq).toBe(1025);
  expect(a.status()).toEqual({ kind: "online", pending: 0 });
  await a.close();
});

it("arch p13: authority downgrade blocks new edits; revoking read access closes the session", async () => {
  const h = setup();
  const options = h.options("a");
  let toClient: ((frame: ServerFrame) => void) | undefined;
  const a = must(
    await createSharedAdapter({
      ...options,
      transport: {
        connect(url) {
          const conn = options.transport.connect(url);
          return {
            ...conn,
            onMessage(listener) {
              toClient = listener;
              return conn.onMessage(listener);
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  toClient?.({ t: "role.changed", role: "viewer" });
  expect(a.role).toBe("viewer");
  expect(a.status()).toEqual({ kind: "read-only", reason: "role" });
  expect(a.submit([add("denied")])).toMatchObject({
    ok: false,
    problem: { code: "PERMISSION_DENIED" },
  });
  toClient?.({ t: "role.changed", role: null });
  expect(a.status()).toEqual({ kind: "closed" });
  expect(h.sent).toHaveLength(0);
  await a.close();
});

it("TASK42-C01: the epoch barrier exposes only this actor's submitted text before checkpoint install", async () => {
  const h = setup();
  const [a, b] = await pair(h);
  const binding = a.text(at);
  const oldAnchor = binding.anchorAt(0);
  const capture = a.drafts;
  if (!capture) throw new Error("Missing draft port");
  const updates: number[] = [];
  const off = capture.subscribe((items) => {
    updates.push(items.length);
  });
  h.disconnect("a");
  const submitted = must(binding.replace(oldAnchor, oldAnchor, "Private submitted text"));
  h.holdCheckpoints();
  h.restore(seed());
  await h.reconnect();
  expect(a.status()).toEqual({ kind: "read-only", reason: "epoch" });
  expect(binding.indexOf(oldAnchor)).toBeNull();
  expect(await outcome(submitted)).toBe("STALE_EPOCH");
  expect(capture.list()).toMatchObject([{ texts: [{ at, text: "Private submitted text" }] }]);
  expect(b.drafts?.list()).toEqual([]);
  expect(updates).toEqual([1]);
  h.releaseCheckpoint(2);
  await h.flush();
  expect(a.status()).toEqual({ kind: "online", pending: 0 });
  expect(a.text(at).read()).toBe("");
  expect(h.sent).toHaveLength(0);
  off();
  await a.close();
  await b.close();
});

it("TASK-42: phase 1 asset port returns unavailable and omitted features have no capability", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  expect(a.capabilities).toEqual(["offlineQueue"]);
  expect(a.presence).toBeUndefined();
  expect(a.resources).toBeUndefined();
  expect(a.history).toBeUndefined();
  expect(a.assets.status("asset")).toBe("unavailable");
  const calls = [
    a.assets.stage(new Blob(), "asset"),
    a.assets.retry("asset"),
    a.assets.read("asset", "original"),
  ];
  for (const result of await Promise.all(calls)) {
    expect(result).toMatchObject({ ok: false, problem: { code: "UNAVAILABLE" } });
  }
  await a.close();
});
