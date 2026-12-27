import { describe, expect, it, vi } from "vitest";
import {
  canonicalJson,
  LIMITS,
  sha256Hex,
  type Capability,
  type ClientFrame,
  type HttpBodies,
  type JsonValue,
  type PresenceValue,
  type Op,
  type Result,
  type Scene,
  type SceneNode,
  type ServerFrame,
} from "@blanco/model";
import { coreRules, coreShapes, createRuleSet } from "@blanco/rules";
import { defineAdapterContract, type Change, type Receipt, type Session } from "@blanco/session";
import {
  createMemoryPendingStore,
  createSharedAdapter,
  type PendingStore,
  type SharedAdapterOptions,
} from "./index";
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
const place = (id: string, x: number): Extract<Op, { op: "node.place" }> => ({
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
  expect(h.hellos[0]).toMatchObject({ epoch: 0, since: 0, protocol: 2 });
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
    { id: "dependent" },
    { id: "first", affected: ["first-node"], description: "First" },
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

it.each(["a-first", "b-first"] as const)(
  "TASK-73: two adapters from one baseline merge text in either commit order (%s)",
  async (order) => {
    const h = setup();
    const [a, b] = await pair(h);
    const textA = a.text(at);
    const textB = b.text(at);
    const fromA = textA.anchorAt(0);
    const fromB = textB.anchorAt(0);
    const first = order === "a-first" ? textA : textB;
    const second = order === "a-first" ? textB : textA;
    const firstAnchor = order === "a-first" ? fromA : fromB;
    const secondAnchor = order === "a-first" ? fromB : fromA;
    expect(
      must(first.replace(firstAnchor, firstAnchor, order === "a-first" ? "A" : "B")).local,
    ).toBe("volatile");
    await h.flush();
    expect(
      must(second.replace(secondAnchor, secondAnchor, order === "a-first" ? "B" : "A")).local,
    ).toBe("volatile");
    await h.flush();
    expect(h.sent.map(({ txn }) => txn.ops[0]?.op)).toEqual(["text.edit", "text.edit"]);
    expect(textA.read()).toBe(textB.read());
    expect(textA.read()).toHaveLength(2);
    expect(textA.read()).toContain("A");
    expect(textA.read()).toContain("B");
    textA.release();
    textB.release();
    await a.close();
    await b.close();
  },
);

it("TASK-73: an anchor keeps its place across a remote insert before it", async () => {
  const base = seed();
  const scene: Scene = {
    ...base,
    nodes: base.nodes.map((node) =>
      node.id === "card" ? { ...node, texts: { label: "ab" } } : node,
    ),
  };
  const h = setup(scene);
  const [a, b] = await pair(h);
  const textA = a.text(at);
  const textB = b.text(at);
  const anchor = textA.anchorAt(1);
  const from = textB.anchorAt(0);
  must(textB.replace(from, from, "X"));
  await h.flush();
  expect(textA.read()).toBe("Xab");
  expect(textA.indexOf(anchor)).toBe(2);
  textA.release();
  textB.release();
  await a.close();
  await b.close();
});

it("TASK-73: a reload with pending text.edit resends one transaction", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const open = async (): Promise<Session> =>
    must(
      await createSharedAdapter({ ...h.options("a"), pendingStore: store }).open({
        boardId: "room",
      }),
    );
  const first = await open();
  await h.flush();
  h.disconnect("a");
  const binding = first.text(at);
  const from = binding.anchorAt(0);
  const receipt = must(binding.replace(from, from, "queued"));
  expect(binding.read()).toBe("queued");
  binding.release();
  await first.close();

  const reopened = await open();
  await h.flush();
  expect(h.sent.map(({ txn }) => txn.id)).toEqual([receipt.txnId]);
  expect(h.sent[0]?.txn.ops[0]?.op).toBe("text.edit");
  expect(await outcome(receipt)).toBe("UNAVAILABLE");
  expect(h.accepted).toHaveLength(1);
  const read = reopened.text(at);
  expect(read.read()).toBe("queued");
  read.release();
  await reopened.close();
});

it("TASK-73: a rejected edit restores the baseline and keeps the typed text as a draft", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const a = must(
    await createSharedAdapter({ ...h.options("a"), pendingStore: store }).open({
      boardId: "room",
    }),
  );
  await h.flush();
  h.disconnect("a");
  const binding = a.text(at);
  const baseline = binding.read();
  const from = binding.anchorAt(baseline.length);
  const receipt = must(binding.replace(from, from, "typed"));
  expect(binding.read()).toBe("typed");
  await h.flush();
  const queued = must(await store.load({ boardId: "room", actorId: "a" })).pending[0];
  if (!queued) throw new Error("Missing queued text edit");
  h.deny(queued.txn.id);
  await h.reconnect();
  await h.flush();
  expect(await outcome(receipt)).toBe("RULE_VIOLATION");
  expect(binding.read()).toBe(baseline);
  expect(a.drafts?.list()).toMatchObject([{ id: receipt.txnId, texts: [{ at, text: "typed" }] }]);
  binding.release();
  await a.close();
});

it("TASK73-V02: a held rejection after reload preserves text based on earlier Yjs edits", async () => {
  const h = setup({
    ...seed(),
    nodes: [{ ...node("card"), texts: { label: "base" } }, node("other", "a")],
  });
  const history = await open(h, "b");
  const store = createMemoryPendingStore();
  const scope = { boardId: "room", actorId: "a" };
  const reopen = async () =>
    must(
      await createSharedAdapter({
        ...h.options("a"),
        pendingStore: store,
      }).open({ boardId: "room" }),
    );
  let current: Session | undefined;
  try {
    await h.flush();
    const prior = history.text(at);
    const priorEnd = prior.anchorAt(4);
    must(prior.replace(priorEnd, priorEnd, " history"));
    await h.flush();
    expect(prior.read()).toBe("base history");

    current = await reopen();
    await h.flush();
    const text = current.text(at);
    const end = text.anchorAt(text.read().length);
    const receipt = must(text.replace(end, end, " typed"));
    expect(text.read()).toBe("base history typed");
    h.deny(receipt.txnId);
    // Leave the transaction marked sent in the journal and lose its rejection on close.
    await h.flush((frame) => frame.t !== "reject");
    expect(h.sent.filter(({ actor }) => actor === "a")).toHaveLength(1);
    expect(must(await store.load(scope)).pending[0]?.sent).toBe(true);
    await current.close();
    current = await reopen();
    await h.flush();

    expect(h.sent.filter(({ actor }) => actor === "a").map(({ txn }) => txn.id)).toEqual([
      receipt.txnId,
      receipt.txnId,
    ]);
    expect(current.text(at).read()).toBe("base history");
    expect(current.drafts?.list()).toMatchObject([
      {
        id: receipt.txnId,
        problem: { code: "RULE_VIOLATION" },
        texts: [{ at, text: "base history typed" }],
      },
    ]);
    expect(h.accepted).toHaveLength(1);
  } finally {
    await Promise.all([history.close(), current?.close()]);
  }
});

it("TASK-73: without richTextMerge the binding still submits text.replaceIf", async () => {
  const h = setup();
  const options = h.options("a");
  const a = must(
    await createSharedAdapter({
      ...options,
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              return link.onMessage((frame) => {
                listener(
                  frame.t === "welcome"
                    ? {
                        ...frame,
                        capabilities: frame.capabilities.filter((item) => item !== "richTextMerge"),
                      }
                    : frame,
                );
              });
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  expect(a.capabilities).not.toContain("richTextMerge");
  const binding = a.text(at);
  const from = binding.anchorAt(0);
  must(binding.replace(from, from, "plain"));
  await h.flush();
  expect(h.sent[0]?.txn.ops[0]?.op).toBe("text.replaceIf");
  expect(binding.read()).toBe("plain");
  binding.release();
  await a.close();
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

it("R-18: 500 deterministic two-client schedules with reopen end at the authority's canonical scene", async () => {
  let rng = 0x42a09;
  const next = (max: number): number => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return (rng >>> 8) % max;
  };
  for (let schedule = 0; schedule < 500; schedule++) {
    const h = setup();
    const store = createMemoryPendingStore();
    const reopen = async (actor: string): Promise<Session> =>
      must(
        await createSharedAdapter({ ...h.options(actor), pendingStore: store }).open({
          boardId: "room",
        }),
      );
    const observe = (client: Session, actor: string) =>
      client.drafts?.subscribe((drafts) => {
        for (const draft of drafts) h.recordDraft(actor, draft.txnId);
      });
    const clients: [Session, Session] = [await reopen("a"), await reopen("b")];
    const observers = [observe(clients[0], "a"), observe(clients[1], "b")];
    await h.flush();
    for (let step = 0; step < 18; step++) {
      const side = next(2) === 0 ? 0 : 1,
        a = clients[side],
        who = side === 0 ? "a" : "b";
      const id = `s${String(schedule)}-${String(step)}`;
      switch (next(12)) {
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
        case 11:
          observers[side]?.();
          await a.close();
          clients[side] = await reopen(who);
          observers[side] = observe(clients[side], who);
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

it("TASK-42: shared asset port returns unavailable and omitted features have no capability", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  expect(a.capabilities).not.toContain("assets");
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

describe("TASK-76 B-03 shared uploads", () => {
  const image = (): Blob => new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  const denied = {
    ok: false,
    problem: {
      code: "UNAVAILABLE",
      message: "The object store is unavailable",
      requestId: "asset-store-1",
      retryable: true,
    },
  } as const;

  async function setupUpload(role: "editor" | "viewer" = "editor", offered = true) {
    let finishPut: (result: Result<void>) => void = () => {
      throw new Error("No upload was started");
    };
    const h = createAuthority(seed(), rules, {
      roles: { a: role },
      assets: {
        put: () =>
          new Promise<Result<void>>((resolve) => {
            finishPut = resolve;
          }),
      },
    });
    const options = h.options("a");
    const transport = options.assetTransport;
    if (!transport) throw new Error("The authority has no asset transport");
    const reserve = vi.spyOn(transport, "reserve");
    const put = vi.spyOn(transport, "put");
    const read = vi.spyOn(transport, "read");
    const configured = {
      ...options,
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              return link.onMessage((frame) => {
                listener(
                  frame.t === "welcome" && !offered
                    ? {
                        ...frame,
                        capabilities: frame.capabilities.filter((item) => item !== "assets"),
                      }
                    : frame,
                );
              });
            },
          };
        },
      },
    } satisfies SharedAdapterOptions;
    const session = must(await createSharedAdapter(configured).open({ boardId: "room" }));
    await h.flush();
    return {
      h,
      session,
      reserve,
      put,
      read,
      finish: (result: Result<void>) => {
        finishPut(result);
      },
    };
  }

  it("R8-G: concurrent and subsequent picks share the same PUT", async () => {
    const { session, finish, reserve, put } = await setupUpload();
    try {
      const [first, second] = await Promise.all([
        session.assets.stage(image(), "same.png"),
        session.assets.stage(image(), "same.png"),
      ]);
      const { assetId } = must(first);
      expect(must(second).assetId).toBe(assetId);
      expect(reserve).toHaveBeenCalledOnce();
      const done = session.assets.retry(assetId);
      finish({ ok: true, value: undefined });
      must(await done);
      expect(must(await session.assets.stage(image(), "same.png")).assetId).toBe(assetId);
      expect(put).toHaveBeenCalledOnce();
    } finally {
      await session.close();
    }
  });

  it("R8-G: another pick cannot overwrite a successful PUT with a refusal", async () => {
    const { session, finish, put } = await setupUpload();
    try {
      const original = put.getMockImplementation()!;
      put.mockImplementationOnce(original).mockResolvedValueOnce(permanent);
      const [first, second] = await Promise.all([
        session.assets.stage(image(), "same.png"),
        session.assets.stage(image(), "same.png"),
      ]);
      const { assetId } = must(first);
      expect(must(second).assetId).toBe(assetId);
      finish({ ok: true, value: undefined });
      await put.mock.results[0]?.value;
      expect(session.assets.status(assetId)).toBe("ready");
      expect(session.submit([{ op: "asset.attach", assetId }]).ok).toBe(true);
    } finally {
      await session.close();
    }
  });

  it("R8-G: offline dismissal releases the failed upload without a server request", async () => {
    const { session, finish, h, put, reserve } = await setupUpload();
    try {
      const { assetId } = must(await session.assets.stage(image(), "same.png"));
      const failed = session.assets.retry(assetId);
      await Promise.resolve();
      finish(denied);
      await failed;
      h.disconnect("a");
      await h.flush();
      expect(session.status().kind).toBe("offline");
      session.assets.discardStaged?.(assetId);
      expect(session.assets.problem(assetId)).toBeUndefined();
      expect((await session.prepareReload!(new AbortController().signal)).ok).toBe(true);
      expect(put).toHaveBeenCalledOnce();
      expect(reserve).toHaveBeenCalledOnce();
      expect(h.sent).toHaveLength(0);
    } finally {
      await session.close();
    }
  });

  it("R8-G: a dismissed in-flight upload cannot deliver a late success", async () => {
    const { session, finish } = await setupUpload();
    try {
      const { assetId } = must(await session.assets.stage(image(), "same.png"));
      const wire = session.assets.retry(assetId);
      session.assets.discardStaged?.(assetId);
      expect(session.assets.status(assetId)).toBe("unavailable");
      const changed = vi.fn();
      const off = session.resources.subscribe(changed);
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      expect((await wire).ok).toBe(false);
      expect(changed).not.toHaveBeenCalled();
      expect(session.assets.status(assetId)).toBe("unavailable");
      off();
    } finally {
      await session.close();
    }
  });

  it("R8-G: dismissal preserves a concurrent consumer until its own dismissal", async () => {
    const { session, finish, put } = await setupUpload();
    try {
      const picks = await Promise.all([
        session.assets.stage(image(), "same.png"),
        session.assets.stage(image(), "same.png"),
      ]);
      const { assetId } = must(picks[0]);
      expect(must(picks[1]).assetId).toBe(assetId);
      const first = session.assets.retry(assetId);
      await Promise.resolve();
      finish(denied);
      await first;
      session.assets.discardStaged?.(assetId);
      expect(session.assets.problem(assetId)).toEqual(denied.problem);
      const second = session.assets.retry(assetId);
      await vi.waitFor(() => {
        expect(put).toHaveBeenCalledTimes(2);
      });
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      must(await second);
      session.assets.discardStaged?.(assetId);
      expect(session.assets.status(assetId)).toBe("unavailable");
    } finally {
      await session.close();
    }
  });

  it("R8-H: a failed re-pick releases its claim before the original dismissal", async () => {
    const { session, put, finish } = await setupUpload();
    try {
      const file = image();
      const { assetId } = must(await session.assets.stage(file, "same.png"));
      const first = session.assets.retry(assetId);
      finish(denied);
      expect(await first).toEqual(denied);
      put.mockResolvedValueOnce(denied);
      expect(await session.assets.stage(file, "same.png")).toEqual(denied);
      expect(put).toHaveBeenCalledTimes(2);
      expect(session.assets.problem(assetId)).toEqual(denied.problem);
      session.assets.discardStaged?.(assetId);
      expect(session.assets.problem(assetId)).toBeUndefined();
      expect((await session.prepareReload!(new AbortController().signal)).ok).toBe(true);
    } finally {
      await session.close();
    }
  });

  it.each(["outbox", "attached", "node.add"] as const)(
    "R8-G: dismissal preserves the %s asset",
    async (where) => {
      const { session, finish, reserve, h } = await setupUpload();
      try {
        const { assetId } = must(await session.assets.stage(image(), "same.png"));
        const wire = session.assets.retry(assetId);
        await Promise.resolve();
        finish({ ok: true, value: undefined });
        must(await wire);
        const receipt = must(
          session.submit(
            where === "node.add"
              ? [{ op: "node.add", node: { ...node("new", "s"), assetIds: [assetId] } }]
              : [
                  { op: "asset.attach", assetId },
                  { op: "node.assets", id: "card", assetIds: [assetId] },
                ],
          ),
        );
        if (where === "attached") {
          await h.flush();
          expect(await outcome(receipt)).toBe("applied");
        } else expect(session.outboxStatus().pending).toBe(1);
        expect("discardStaged" in session.assets).toBe(true);
        session.assets.discardStaged?.(assetId);
        expect(session.assets.status(assetId)).toBe("ready");
        must(await session.assets.stage(image(), "same.png"));
        expect(reserve).toHaveBeenCalledOnce();
      } finally {
        await session.close();
      }
    },
  );

  it.each(["saved", "failed", "aborted"] as const)(
    "R7-B: reload during an image upload: %s",
    async (outcome) => {
      const { session, finish } = await setupUpload();
      try {
        must(await session.assets.stage(image(), "picture.png"));
        const ctrl = new AbortController();
        let done = false;
        const saving = session.prepareReload!(ctrl.signal).then((r) => {
          done = true;
          return r;
        });
        for (let i = 0; i < 5; i++) await Promise.resolve();
        expect(done).toBe(false);
        if (outcome === "aborted") ctrl.abort();
        else finish(outcome === "saved" ? { ok: true, value: undefined } : denied);
        const result = await saving;
        expect(result.ok).toBe(outcome === "saved");
        if (!result.ok) expect(result.problem.message).toMatch(/upload/i);
        if (outcome === "aborted") finish({ ok: true, value: undefined });
      } finally {
        await session.close();
      }
    },
  );

  it("R7-B: permanently refused upload leaves no pending reload work", async () => {
    const { session, finish } = await setupUpload();
    try {
      const { assetId } = must(await session.assets.stage(image(), "invalid.png"));
      const put = session.assets.retry(assetId);
      await Promise.resolve();
      finish({
        ok: false,
        problem: {
          code: "VALIDATION",
          requestId: assetId,
          message: "Invalid image",
          retryable: false,
        },
      });
      expect((await put).ok).toBe(false);
      expect(session.assets.problem(assetId)?.message).toBe("Invalid image");
      expect((await session.prepareReload!(new AbortController().signal)).ok).toBe(true);
    } finally {
      await session.close();
    }
  });

  const permanent = {
    ok: false,
    problem: { ...denied.problem, code: "VALIDATION", retryable: false },
  } as const;

  it("R7-B: re-stage retries with the kept bytes", async () => {
    const { session, finish, reserve, put } = await setupUpload();
    try {
      const original = image();
      const { assetId } = must(await session.assets.stage(original, "photo.png"));
      const first = session.assets.retry(assetId);
      await Promise.resolve();
      finish(denied);
      await first;
      const again = session.assets.stage(image(), "photo.png");
      await vi.waitFor(() => {
        expect(put).toHaveBeenCalledTimes(2);
      });
      expect(put.mock.calls[1]?.[2]).toBe(original);
      expect(reserve).toHaveBeenCalledOnce();
      finish({ ok: true, value: undefined });
      expect(must(await again).assetId).toBe(assetId);
    } finally {
      await session.close();
    }
  });

  it("R7-B: permanent refusal releases bytes, refuses retry and re-reserves on re-pick", async () => {
    const { session, finish, reserve, put } = await setupUpload();
    try {
      const file = image();
      // Inspect the actual reservation entry: transport requests cannot expose a retained blob.
      const writes = vi.spyOn(Map.prototype, "set");
      const { assetId } = must(await session.assets.stage(file, "photo.png"));
      const entry: unknown = writes.mock.calls.find(
        ([key, value]) =>
          key === assetId && typeof value === "object" && value !== null && "file" in value,
      )?.[1];
      writes.mockRestore();
      expect(entry).toHaveProperty("file", file);
      const first = session.assets.retry(assetId);
      await Promise.resolve();
      finish(permanent);
      await first;
      expect(entry).not.toHaveProperty("file");
      expect(await session.assets.retry(assetId)).toEqual(permanent);
      expect(put).toHaveBeenCalledOnce();
      const next = image();
      must(await session.assets.stage(next, "photo.png"));
      expect(reserve).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => {
        expect(put).toHaveBeenCalledTimes(2);
      });
      expect(put.mock.calls[1]?.[2]).toBe(next);
      finish({ ok: true, value: undefined });
    } finally {
      await session.close();
    }
  });

  it("R7-B: reload waits only for the remaining pending upload after permanent refusal", async () => {
    const { session, finish } = await setupUpload();
    try {
      const { assetId } = must(await session.assets.stage(image(), "bad.png"));
      const first = session.assets.retry(assetId);
      await Promise.resolve();
      finish(permanent);
      await first;
      must(await session.assets.stage(image(), "good.png"));
      let finished = false;
      const saving = session.prepareReload!(new AbortController().signal).then((result) => {
        finished = true;
        return result;
      });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(finished).toBe(false);
      finish({ ok: true, value: undefined });
      expect((await saving).ok).toBe(true);
    } finally {
      await session.close();
    }
  });

  it("hashes and reserves before uploading, and keeps the session pending until ready", async () => {
    const { session, reserve, put, read, finish } = await setupUpload();
    try {
      const file = image();
      const { assetId } = must(await session.assets.stage(file, "picture.png"));
      expect(reserve).toHaveBeenCalledExactlyOnceWith(
        "room",
        {
          assetId,
          sha256: sha256Hex(new Uint8Array(await file.arrayBuffer())),
          bytes: 3,
          mediaType: "image/png",
          name: "picture.png",
        },
        expect.any(String),
        expect.any(AbortSignal),
      );
      expect(put).toHaveBeenCalledExactlyOnceWith("room", assetId, file, expect.any(AbortSignal));
      expect(reserve.mock.invocationCallOrder[0]).toBeLessThan(
        put.mock.invocationCallOrder[0] ?? 0,
      );
      expect(session.assets.status(assetId)).toBe("pending");
      expect(session.status()).toEqual({ kind: "online", pending: 1 });
      expect(session.outboxStatus()).toEqual({ pending: 0, full: false });
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      await vi.waitFor(() => {
        expect(session.assets.status(assetId)).toBe("ready");
        expect(session.status()).toEqual({ kind: "online", pending: 0 });
      });
      const result = must(await session.assets.read(assetId, "original"));
      expect(read).toHaveBeenCalledExactlyOnceWith(
        "room",
        assetId,
        "original",
        expect.any(AbortSignal),
      );
      expect(await session.assets.read(assetId, "preview")).toMatchObject({ ok: true });
      expect(read).toHaveBeenLastCalledWith("room", assetId, "preview", expect.any(AbortSignal));
      expect(result.type).toBe("image/png");
      expect(new Uint8Array(await result.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
      await session.close();
      expect(session.assets.status(assetId)).toBe("unavailable");
    } finally {
      await session.close();
    }
  });

  it("TASK76-C01: waits for a ready asset and applies its authoritative commit metadata", async () => {
    const { h, session, finish } = await setupUpload();
    const peer = await open(h, "b");
    try {
      await h.flush();
      const { assetId } = must(await session.assets.stage(image(), "picture.png"));
      const op = { op: "asset.attach", assetId } as const;
      expect(session.submit([op])).toMatchObject({ ok: false });
      expect(h.sent).toHaveLength(0);
      const finished = session.assets.retry(assetId);
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      must(await finished);
      const receipt = must(session.submit([op]));
      expect(session.snapshot().scene.assets).toEqual([]);
      expect(session.status()).toEqual({ kind: "online", pending: 1 });
      await h.flush();
      expect(await outcome(receipt)).toBe("applied");
      expect(peer.snapshot().scene.assets).toMatchObject([{ id: assetId, name: "picture.png" }]);
      expect(session.snapshot().scene.assets).toEqual(peer.snapshot().scene.assets);
    } finally {
      await Promise.all([session.close(), peer.close()]);
    }
  });

  it("TASK76-C01: refuses an attachment commit without metadata for a new asset", async () => {
    const { h, session, finish } = await setupUpload();
    const options = h.options("b");
    const peer = must(
      await createSharedAdapter({
        ...options,
        transport: {
          connect(url) {
            const link = options.transport.connect(url);
            return {
              ...link,
              onMessage: (listener) =>
                link.onMessage((frame) => {
                  if (frame.t === "commit") {
                    const { assets, ...incomplete } = frame;
                    expect(assets).toHaveLength(1);
                    listener(incomplete);
                  } else {
                    listener(frame);
                  }
                }),
            };
          },
        },
      }).open({ boardId: "room" }),
    );
    try {
      await h.flush();
      const { assetId } = must(await session.assets.stage(image(), "picture.png"));
      const uploaded = session.assets.retry(assetId);
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      must(await uploaded);
      const receipt = must(session.submit([{ op: "asset.attach", assetId }]));
      await h.flush();
      expect(await outcome(receipt)).toBe("applied");
      expect(peer.snapshot()).toMatchObject({ seq: 0, scene: { assets: [] } });
      expect(peer.status()).toMatchObject({ kind: "offline" });
    } finally {
      await Promise.all([session.close(), peer.close()]);
    }
  });

  it("retries a failed PUT for the same reservation and retains the server problem", async () => {
    const { h, session, reserve, put, finish } = await setupUpload();
    try {
      const { assetId } = must(await session.assets.stage(image(), "picture.png"));
      const initial = session.assets.retry(assetId);
      await Promise.resolve();
      finish(denied);
      expect(await initial).toEqual(denied);
      expect(session.assets.status(assetId)).toBe("failed");
      expect(session.assets.problem(assetId)).toEqual(denied.problem);
      expect(session.status()).toEqual({ kind: "online", pending: 1 });
      const moved = must(session.submit([place("card", 72)]));
      await h.flush();
      expect(await outcome(moved)).toBe("applied");
      expect(h.scene().nodes.find(({ id }) => id === "card")?.pose.x).toBe(72);
      expect(session.status()).toEqual({ kind: "online", pending: 1 });
      const retried = session.assets.retry(assetId);
      expect(session.assets.status(assetId)).toBe("pending");
      await vi.waitFor(() => {
        expect(put).toHaveBeenCalledTimes(2);
      });
      finish({ ok: true, value: undefined });
      expect(await retried).toEqual({ ok: true, value: { assetId } });
      expect(put.mock.calls.map(([, id]) => id)).toEqual([assetId, assetId]);
      expect(reserve).toHaveBeenCalledTimes(1);
    } finally {
      await session.close();
    }
  });

  it("uses the same idempotency key and metadata when retrying a failed reservation", async () => {
    const { session, reserve, put, finish } = await setupUpload();
    try {
      const file = image();
      reserve.mockResolvedValueOnce(denied);
      expect(await session.assets.stage(file, "picture.png")).toEqual(denied);
      expect(put).not.toHaveBeenCalled();
      const { assetId } = must(await session.assets.stage(file, "picture.png"));
      expect(reserve.mock.calls[0]).toEqual(reserve.mock.calls[1]);
      expect(put).toHaveBeenCalledExactlyOnceWith("room", assetId, file, expect.any(AbortSignal));
      await Promise.resolve();
      finish({ ok: true, value: undefined });
      await vi.waitFor(() => {
        expect(session.assets.status(assetId)).toBe("ready");
      });
    } finally {
      await session.close();
    }
  });

  it.each([
    ["viewer", true, "PERMISSION_DENIED"],
    ["editor", false, "UNAVAILABLE"],
  ] as const)(
    "does not reserve as %s when the welcome offer is %s",
    async (role, offered, code) => {
      const { session, reserve } = await setupUpload(role, offered);
      try {
        expect(session.capabilities.includes("assets")).toBe(offered);
        expect(await session.assets.stage(image(), "picture.png")).toMatchObject({
          ok: false,
          problem: { code },
        });
        expect(reserve).not.toHaveBeenCalled();
      } finally {
        await session.close();
      }
    },
  );
});

it("C-07: latest presence wins, oversized updates are rejected, and reconnect resends after ready", async () => {
  const h = setup();
  const frames: ClientFrame[] = [];
  const options = h.options("a");
  const session = must(
    await createSharedAdapter({
      ...options,
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            send(frame) {
              frames.push(frame);
              link.send(frame);
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const presence = session.presence;
  expect(session.capabilities).toContain("presence");
  presence.set({ device: "phone", selection: ["first"] });
  presence.set({ device: "phone", selection: ["discard"] });
  presence.set({ device: "phone", selection: ["latest"] });
  const sent = () => frames.filter((frame) => frame.t === "presence.set");
  expect(sent().map((frame) => frame.value?.selection)).toEqual([["first"]]);
  expect(presence.set({ device: "phone", selection: ["界".repeat(1500)] })).toMatchObject({
    ok: false,
    problem: { code: "TOO_LARGE" },
  });
  await h.advance(66);
  expect(sent()).toHaveLength(1);
  await h.advance(1);
  expect(sent().map((frame) => frame.value?.selection)).toEqual([["first"], ["latest"]]);
  h.disconnect("a");
  await h.reconnect((frame) => frame.t !== "ready");
  expect(sent()).toHaveLength(2);
  await h.flush();
  expect(sent().at(-1)?.value?.selection).toEqual(["latest"]);
  expect(sent()).toHaveLength(3);
  expect(session.snapshot().seq).toBe(0);
  await session.close();
});

it("C-07: incoming presence handles expiry, explicit clears, and own actor filtering", async () => {
  const h = setup();
  const callbacks: ((frame: ServerFrame) => void)[] = [];
  const options = h.options("a");
  const session = must(
    await createSharedAdapter({
      ...options,
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              callbacks.push(listener);
              return link.onMessage(listener);
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const members: string[][] = [];
  const presence = session.presence;
  const off = presence.subscribe((items) => {
    members.push(items.map(({ actorId }) => actorId));
  });
  const send = (id: string, value: PresenceValue | null): void => {
    callbacks.at(-1)?.({ t: "presence.set", actor: { id, name: id }, sessionId: id, value });
  };
  const value = { device: "desktop", selection: [] } as const;
  send("a", value);
  send("b", value);
  send("b", null);
  send("c", value);
  await h.advance(29_999);
  expect(members).toEqual([[], ["b"], [], ["c"]]);
  await h.advance(1);
  expect(members).toEqual([[], ["b"], [], ["c"], []]);
  off();
  expect(session.snapshot().seq).toBe(0);
  await session.close();
});

it("arch p18: resources pass through HTTP failures, identify changed resources, and requery after reconnect", async () => {
  const h = setup();
  const callbacks: ((frame: ServerFrame) => void)[] = [];
  const received: unknown[] = [];
  const denied = {
    ok: false,
    problem: { code: "RATE_LIMITED", requestId: "request", retryable: true, message: "Slow down" },
  } as const;
  const options = h.options("a");
  const a = must(
    await createSharedAdapter({
      ...options,
      http(operationId: string, input: JsonValue) {
        received.push([operationId, input]);
        return Promise.resolve(denied);
      },
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              callbacks.push(listener);
              return link.onMessage(listener);
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  const notices: string[][] = [];
  const resources = a.resources;
  const off = resources.subscribe((kind, id) => {
    notices.push([kind, id]);
  });
  await h.flush();
  expect(await resources.call("comments.list", { board: "room" })).toBe(denied);
  callbacks.at(-1)?.({ t: "resource.changed", kind: "thread", id: "one" });
  h.disconnect("a");
  await h.reconnect();
  expect(received).toEqual([["comments.list", { board: "room" }]]);
  expect(notices).toEqual([
    ["thread", "one"],
    ["*", ""],
  ]);
  off();
  off();
  await a.close();
});

it("C-06 T-07 hard rules 8 and 9: refuses overflow and resumes after durable ack cleanup", async () => {
  const h = setup();
  const stored = createMemoryPendingStore();
  const scope = { boardId: "room", actorId: "a" };
  let finishFirst!: () => void;
  const firstCompletion = new Promise<void>((resolve) => {
    finishFirst = resolve;
  });
  const pendingStore: PendingStore = {
    ...stored,
    async complete(board, txn) {
      if (txn.id === "first") await firstCompletion;
      return await stored.complete(board, txn);
    },
  };
  const a = must(
    await createSharedAdapter({
      ...h.options("a"),
      pendingStore,
      pendingTransactionLimit: 2,
    }).open({ boardId: "room" }),
  );
  await h.flush();
  h.disconnect("a");
  must(a.submit([place("card", 10)], { txnId: "first" }));
  must(a.submit([place("card", 20)], { txnId: "second" }));
  const atLimit = a.snapshot();
  expect(a.submit([place("card", 30)], { txnId: "refused" })).toMatchObject({
    ok: false,
    problem: { code: "QUOTA" },
  });
  expect(a.snapshot()).toBe(atLimit);
  expect(a.outboxStatus()).toEqual({ pending: 2, full: true });
  expect(a.status()).toEqual({ kind: "offline", pending: 2 });
  expect(a.submit([place("card", 20)], { txnId: "second" })).toMatchObject({ ok: true });
  must(a.presence.set({ device: "phone", selection: ["card"] }));
  const binding = a.text(at);
  const start = binding.anchorAt(0);
  expect(binding.replace(start, start, "Not queued")).toMatchObject({
    ok: false,
    problem: { code: "QUOTA" },
  });
  expect(a.drafts?.list()).toEqual([]);
  expect(a.snapshot()).toBe(atLimit);
  await h.flush();
  expect(must(await stored.load(scope)).pending.map(({ txn }) => txn.id)).toEqual([
    "first",
    "second",
  ]);
  expect(h.sent).toHaveLength(0);

  const updates: ReturnType<typeof a.outboxStatus>[] = [];
  const unsubscribe = a.subscribeStatus(() => {
    updates.push(a.outboxStatus());
  });
  const withoutAck = (frame: ServerFrame) => frame.t !== "ack";
  await h.reconnect(withoutAck);
  const firstAck = h.take((frame) => frame.t === "ack" && frame.txnId === "first");
  firstAck.deliver();
  await h.flush(withoutAck);
  expect(a.outboxStatus()).toEqual({ pending: 2, full: true });
  finishFirst();
  await h.flush(withoutAck);
  expect(a.outboxStatus()).toEqual({ pending: 1, full: false });
  expect(updates).toContainEqual({ pending: 1, full: false });
  const accepted = must(a.submit([place("card", 30)], { txnId: "third" }));
  await h.flush();
  expect(await outcome(accepted)).toBe("applied");
  expect(a.outboxStatus()).toEqual({ pending: 0, full: false });
  expect(h.sent.map(({ txn }) => txn.id)).toEqual(["first", "second", "third"]);
  expect(must(await stored.load(scope)).pending).toEqual([]);
  unsubscribe();
  await a.close();
});

it("C-06 T-07 hard rules 8 and 9: reopening retains every persisted transaction above the limit", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const reopen = async (limit: number) =>
    must(
      await createSharedAdapter({
        ...h.options("a"),
        pendingStore: store,
        pendingTransactionLimit: limit,
      }).open({ boardId: "room" }),
    );
  const a = await reopen(3);
  await h.flush();
  h.disconnect("a");
  for (const [id, x] of [
    ["one", 1],
    ["two", 2],
    ["three", 3],
  ] as const) {
    must(a.submit([place("card", x)], { txnId: id }));
  }
  await a.close();
  const restored = await reopen(2);
  expect(restored.outboxStatus()).toEqual({ pending: 3, full: true });
  await h.flush((frame) => frame.t !== "ack");
  expect(restored.outboxStatus()).toEqual({ pending: 3, full: true });
  expect(restored.submit([place("card", 4)])).toMatchObject({
    ok: false,
    problem: { code: "QUOTA" },
  });
  expect(h.sent.map(({ txn }) => txn.id)).toEqual(["one", "two", "three"]);
  await h.flush();
  expect(restored.outboxStatus()).toEqual({ pending: 0, full: false });
  expect(h.scene().nodes.find(({ id }) => id === "card")?.pose.x).toBe(3);
  await restored.close();
});

it("TR-46 failure 2: close and reopen keeps original offline work private and resends only after ready", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const reopen = async (actor: string): Promise<Session> =>
    must(
      await createSharedAdapter({ ...h.options(actor), pendingStore: store }).open({
        boardId: "room",
      }),
    );
  const a = await reopen("a");
  await h.flush();
  h.disconnect("a");
  must(a.submit([add("offline")], { txnId: "original" }));
  await a.close();
  const b = await reopen("b");
  await h.flush();
  expect(has(b, "offline")).toBe(false);
  expect(h.sent).toHaveLength(0);
  const recovered = await reopen("a");
  const ready = h.take((frame) => frame.t === "ready");
  await h.flush();
  expect(h.sent).toHaveLength(0);
  ready.deliver();
  await h.flush();
  expect(has(recovered, "offline")).toBe(true);
  expect(h.sent.map(({ txn }) => txn.id)).toEqual(["original"]);
  expect(h.accepted).toHaveLength(1);
  await recovered.close();
  await b.close();
});

it("R-18: reopened old-epoch pending text becomes a durable actor-bound draft", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const reopen = async (actor: string): Promise<Session> =>
    must(
      await createSharedAdapter({ ...h.options(actor), pendingStore: store }).open({
        boardId: "room",
      }),
    );
  const a = await reopen("a");
  await h.flush();
  h.disconnect("a");
  const binding = a.text(at);
  const start = binding.anchorAt(0);
  const receipt = must(binding.replace(start, start, "durable copy"));
  await a.close();
  h.restore(seed());
  const restored = await reopen("a");
  await h.flush();
  expect(restored.drafts?.list()).toMatchObject([
    {
      id: receipt.txnId,
      epoch: 1,
      problem: { code: "STALE_EPOCH" },
      texts: [{ at, text: "durable copy" }],
    },
  ]);
  expect(h.sent).toEqual([]);
  await restored.close();
  const again = await reopen("a");
  await h.flush();
  expect(again.drafts?.list()).toHaveLength(1);
  again.drafts?.discard(receipt.txnId);
  await again.close();
  const discarded = await reopen("a");
  await h.flush();
  expect(discarded.drafts?.list()).toEqual([]);
  await discarded.close();
});

it("hard rule 8: failed queue writes never transmit and later dependent writes do not persist", async () => {
  const h = setup();
  const stored = createMemoryPendingStore();
  const calls: string[] = [];
  const quota = {
    ok: false,
    problem: { code: "QUOTA", message: "Could not save", requestId: "first", retryable: false },
  } as const;
  const a = must(
    await createSharedAdapter({
      ...h.options("a"),
      pendingStore: {
        ...stored,
        queue(scope, entry) {
          calls.push(entry.txn.id);
          return entry.txn.id === "first" ? Promise.resolve(quota) : stored.queue(scope, entry);
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const first = must(a.submit([add("one")], { txnId: "first" }));
  const second = must(a.submit([add("two")], { txnId: "second", dependsOn: ["first"] }));
  expect(await outcome(first)).toBe("QUOTA");
  await a.close();
  expect(await outcome(second)).toBe("QUOTA");
  expect(h.sent).toEqual([]);
  expect(calls).toEqual(["first"]);
  expect(must(await stored.load({ boardId: "room", actorId: "a" })).pending).toEqual([]);
});

it("R-18, TASK-61: a described sent record reopens through a checkpoint and learns a lost receipt", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const adapter = createSharedAdapter({ ...h.options("a"), pendingStore: store });
  const a = must(await adapter.open({ boardId: "room" }));
  await h.flush();
  must(a.submit([add("once")], { txnId: "once", description: "Create object" }));
  await h.flush((frame) => frame.t !== "ack");
  expect(h.accepted).toHaveLength(1);
  await a.close();
  const b = must(await adapter.open({ boardId: "room" }));
  await h.flush();
  expect(h.sent.map(({ txn }) => txn)).toEqual([h.sent[0]?.txn, h.sent[0]?.txn]);
  expect(h.sent[1]?.txn).toMatchObject({ description: "Create object" });
  expect(h.accepted).toHaveLength(1);
  expect(b.drafts?.list()).toEqual([]);
  expect(b.status()).toEqual({ kind: "online", pending: 0 });
  expect(canonicalJson(b.snapshot().scene)).toBe(canonicalJson(h.scene()));
  await b.close();
});

it("hard rule 8: the authority sees no frame until both queue and sent marker are durable", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  let releaseQueue!: () => void;
  let releaseSent!: () => void;
  const queueGate = new Promise<void>((resolve) => {
    releaseQueue = resolve;
  });
  const sentGate = new Promise<void>((resolve) => {
    releaseSent = resolve;
  });
  const a = must(
    await createSharedAdapter({
      ...h.options("a"),
      pendingStore: {
        ...store,
        async queue(scope, entry) {
          await queueGate;
          return store.queue(scope, entry);
        },
        async markSent(scope, txn) {
          await sentGate;
          return store.markSent(scope, txn);
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const receipt = must(a.submit([add("new")], { txnId: "held" }));
  expect(receipt.local).toBe("volatile");
  await h.flush();
  expect(h.sent).toHaveLength(0);
  releaseQueue();
  await h.flush();
  expect(h.sent).toHaveLength(0);
  releaseSent();
  await h.flush();
  expect(h.sent).toHaveLength(1);
  expect(await outcome(receipt)).toBe("applied");
  await a.close();
});

it("TASK45-C03: a late subscriber synchronously receives one current member snapshot", async () => {
  const h = setup();
  const a = must(await createSharedAdapter(h.options("a")).open({ boardId: "room" }));
  const b = must(await createSharedAdapter(h.options("b")).open({ boardId: "room" }));
  await h.flush();
  const view = { center: { x: 25, y: 40 }, zoom: 2 } as const;
  must(a.presence.set({ device: "phone", selection: ["card"], view }));
  await h.flush();
  const current = vi.fn();
  const cleanup = b.presence.subscribe(current);
  expect(current).toHaveBeenCalledExactlyOnceWith([
    { actorId: "a", name: "a", value: { device: "phone", selection: ["card"], view } },
  ]);
  const own = vi.fn();
  const stopOwn = a.presence.subscribe(own);
  expect(own).toHaveBeenCalledExactlyOnceWith([]);
  await a.close();
  await h.flush();
  expect(current).toHaveBeenCalledTimes(2);
  expect(current).toHaveBeenLastCalledWith([]);
  cleanup();
  stopOwn();
  await b.close();
});

it("TASK48-C01: isolation records the clock time and lists drafts newest first, including after reopen", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const start = Date.parse("2026-11-30T12:00:00Z");
  let now = start;
  const options = h.options("a");
  const adapter = createSharedAdapter({
    ...options,
    clock: { ...options.clock, now: () => now },
    pendingStore: store,
  });
  const a = must(await adapter.open({ boardId: "room" }));
  await h.flush();
  const port = a.drafts;
  if (!port) throw new Error("Missing draft port");
  const changed = vi.fn();
  const stop = port.subscribe(changed);
  const isolate = async (id: string, time: number): Promise<void> => {
    h.deny(id);
    const receipt = must(a.submit([add(`node-${id}`)], { txnId: id }));
    now = time;
    await h.flush();
    expect(await outcome(receipt)).toBe("RULE_VIOLATION");
  };
  await isolate("old", start + 1_000);
  await isolate("alpha", start + 3_000);
  await isolate("zeta", start + 3_000);
  const expected = [
    { id: "alpha", isolatedAt: start + 3_000 },
    { id: "zeta", isolatedAt: start + 3_000 },
    { id: "old", isolatedAt: start + 1_000 },
  ];
  expect(port.list()).toMatchObject(expected);
  expect(changed).toHaveBeenLastCalledWith(port.list());
  stop();
  await a.close();

  now += 60_000;
  const reopened = must(await adapter.open({ boardId: "room" }));
  await h.flush();
  expect(reopened.drafts?.list()).toMatchObject(expected);
  await reopened.close();
});

it("TASK-60: a remote commit carries its actor and optional history description", async () => {
  const h = setup();
  const a = await open(h);
  await h.flush();
  const changes: Change[] = [];
  const stop = a.subscribe((change) => {
    changes.push(change);
  });
  try {
    h.remote([place("card", 50)]);
    const remote = h.take((f) => f.t === "commit");
    Object.assign(remote.frame, { description: "Move object" });
    remote.deliver();
    expect(changes.at(-1)).toMatchObject({
      source: "remote",
      affected: ["card"],
      attribution: { actor: { id: "remote", name: "Remote" }, description: "Move object" },
    });
    changes.length = 0;
    const own = must(a.submit([place("other", 80)], { description: "Move object" }));
    await h.flush();
    expect(await outcome(own)).toBe("applied");
    expect(changes.some(({ source }) => source === "local")).toBe(true);
    expect(changes.every((change) => !("attribution" in change))).toBe(true);
  } finally {
    stop();
    await a.close();
  }
});

it.each([false, true])(
  "TASK-60: buffered remote commits keep each author when a subscriber submits=%s",
  async (submitDuringDelivery) => {
    const h = setup();
    const [a, b] = await pair(h);
    const changes: Change[] = [];
    let submitted = false;
    const stop = a.subscribe((change) => {
      changes.push(change);
      if (submitDuringDelivery && !submitted && change.attribution?.actor.id === "remote") {
        submitted = true;
        must(a.submit([place("card", 125)]));
      }
    });
    try {
      h.disconnect("a");
      h.remote([place("card", 70)]);
      must(b.submit([place("other", 90)]));
      await h.flush();
      await h.reconnect();
      expect(a.snapshot().seq).toBe(submitDuringDelivery ? 3 : 2);
      expect(changes.filter(({ attribution }) => attribution !== undefined)).toEqual([
        expect.objectContaining({
          affected: ["card"],
          attribution: { actor: { id: "remote", name: "Remote" } },
        }),
        expect.objectContaining({
          affected: ["other"],
          attribution: { actor: h.accepted[1]?.actor },
        }),
      ]);
      expect(changes.slice(0, 2).map(({ source }) => source)).toEqual(["remote", "remote"]);
    } finally {
      stop();
      await a.close();
      await b.close();
    }
  },
);

it("TASK-60: a remote commit applied with a checkpoint keeps its author on the correction", async () => {
  const h = setup();
  h.holdCheckpoints();
  const a = await open(h);
  const changes: Change[] = [];
  const stop = a.subscribe((change) => {
    changes.push(change);
  });
  try {
    await h.flush();
    h.remote([place("card", 70)]);
    await h.flush();
    h.releaseCheckpoint(1);
    await h.flush();
    expect(a.snapshot().seq).toBe(1);
    expect(changes).toContainEqual(
      expect.objectContaining({
        source: "correction",
        affected: ["card"],
        attribution: { actor: { id: "remote", name: "Remote" } },
      }),
    );
  } finally {
    stop();
    await a.close();
  }
});

it("TASK-61: submitted descriptions travel from the sender through the commit to peer attribution", async () => {
  const h = setup();
  const [a, b] = await pair(h);
  const changes: Change[] = [];
  const stop = b.subscribe((change) => {
    changes.push(change);
  });
  try {
    const description = "Move card to review";
    const opts = { txnId: "described", description };
    const ops = [place("card", 42)];
    const receipt = must(a.submit(ops, opts));
    expect(must(a.submit(ops, opts))).toBe(receipt);
    await h.flush();
    expect(await outcome(receipt)).toBe("applied");
    expect(h.sent[0]?.txn).toMatchObject({ description });
    expect(h.accepted[0]).toMatchObject({ description });
    expect(changes.find(({ source }) => source === "remote")?.attribution).toMatchObject({
      actor: h.accepted[0]?.actor,
      description,
    });
    expect(a.submit(ops, { ...opts, description: "Move card to backlog" })).toMatchObject({
      ok: false,
      problem: { code: "ID_REUSE" },
    });
    expect(h.sent).toHaveLength(1);
  } finally {
    stop();
    await a.close();
    await b.close();
  }
});

it.each(["📍".repeat(201), "Move <em>card</em>"])(
  "TASK-61: invalid descriptions are refused before queuing or sending (%s)",
  async (description) => {
    const h = setup();
    const a = await open(h);
    await h.flush();
    try {
      expect(a.submit([place("card", 42)], { description })).toMatchObject({
        ok: false,
        problem: { code: "VALIDATION" },
      });
      await h.flush();
      expect(a.snapshot().pendingIds).toEqual([]);
      expect(h.sent).toEqual([]);
    } finally {
      await a.close();
    }
  },
);

it("TASK-61: legacy saved display metadata does not change a previously sent wire transaction", async () => {
  const h = setup();
  const store = createMemoryPendingStore();
  const a = await open(h);
  await h.flush();
  const receipt = must(a.submit([add("once")], { txnId: "legacy" }));
  await h.flush();
  expect(await outcome(receipt)).toBe("applied");
  const original = h.sent[0]?.txn;
  if (!original) throw new Error("Missing original transaction");
  expect(original).not.toHaveProperty("description");
  const scope = { boardId: "room", actorId: "a" };
  must(
    await store.queue(scope, {
      txn: original,
      normalized: original.ops,
      inverse: [],
      submittedAt: 0,
      sent: true,
      description: "Create object (old local metadata)",
    }),
  );
  await a.close();
  const reopened = must(
    await createSharedAdapter({ ...h.options("a"), pendingStore: store }).open({
      boardId: "room",
    }),
  );
  try {
    await h.flush();
    expect(h.sent.map(({ txn }) => txn)).toEqual([original, original]);
    expect(h.accepted).toHaveLength(1);
    expect(must(await store.load(scope)).pending).toEqual([]);
    expect(reopened.drafts?.list()).toEqual([]);
  } finally {
    await reopened.close();
  }
});

it("TASK65-03: welcome advertises only implemented capabilities and carries their changes across reconnect", async () => {
  const h = setup();
  const options = h.options("a");
  let granted: readonly Capability[] = [
    "history",
    "assets",
    "richTextMerge",
    "offlineQueue",
    "history",
  ];
  const notifications: (readonly Capability[])[] = [];
  const a = must(
    await createSharedAdapter({
      ...options,
      getMyHistory: () =>
        Promise.resolve({
          ok: true,
          value: {
            ...authorityHeads(0, 0, ""),
            undo: { kind: "unavailable", reason: "empty" },
          },
        }),
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              return link.onMessage((frame) => {
                listener(frame.t === "welcome" ? { ...frame, capabilities: granted } : frame);
              });
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  const off = a.subscribeStatus(() => {
    notifications.push(a.capabilities);
  });
  expect(a.capabilities).toEqual([]);
  expect(a.history).toBeUndefined();
  await h.flush();
  expect(a.capabilities).toEqual(["history", "richTextMerge", "offlineQueue"]);
  expect(a.history?.undoTarget()).toBeNull();
  expect(a.history?.redoTarget()).toBeNull();
  expect(notifications).toContainEqual(["history", "richTextMerge", "offlineQueue"]);
  h.disconnect("a");
  granted = ["presence"];
  await h.reconnect();
  expect(a.capabilities).toEqual(["presence"]);
  expect(a.history).toBeUndefined();
  expect(a.submit([{ op: "history.undo", txnId: "unknown" }])).toMatchObject({
    ok: false,
    problem: { code: "UNAVAILABLE" },
  });
  off();
  await a.close();
});

it("TASK65-03: peer role changes notify status even when its kind and reason stay equal", async () => {
  const h = setup();
  const options = h.options("a");
  let incoming: ((frame: ServerFrame) => void) | undefined;
  const a = must(
    await createSharedAdapter({
      ...options,
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            onMessage(listener) {
              incoming = listener;
              return link.onMessage(listener);
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const roles: Session["role"][] = [];
  const off = a.subscribeStatus(() => {
    roles.push(a.role);
  });
  incoming?.({ t: "role.changed", role: "viewer" });
  expect(a.status()).toEqual({ kind: "read-only", reason: "role" });
  const viewerStatus = a.status();
  incoming?.({ t: "role.changed", role: "commenter" });
  expect(a.status()).not.toBe(viewerStatus);
  expect(a.status()).toEqual({ kind: "read-only", reason: "role" });
  expect(roles).toEqual(["viewer", "commenter"]);
  off();
  await a.close();
});

it("TASK65-03: history offers confirmed own targets and sends undo and redo as authority-only transactions", async () => {
  const h = setup();
  const options = h.options("a");
  const seen: ClientFrame[] = [];
  const prior = seed().nodes[0]?.pose.x ?? 0;
  const a = must(
    await createSharedAdapter({
      ...options,
      getMyHistory() {
        const epoch = h.epoch();
        const commits = h.accepted.filter((frame) => frame.epoch === epoch);
        const own = commits.filter((frame) => frame.actor.id === "a");
        const latest = own.at(-1)?.txnId;
        const body = authorityHeads(own.length, commits.at(-1)?.seq ?? 0, latest ?? "", epoch);
        const empty = { kind: "unavailable", reason: "empty" } as const;
        return Promise.resolve({
          ok: true,
          value: {
            ...body,
            undo: latest && latest !== "undo" ? body.undo : empty,
            redo: latest === "undo" ? { kind: "target", txnId: latest } : empty,
          },
        });
      },
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            send(frame) {
              seen.push(frame);
              const op = frame.t === "submit" ? frame.txn.ops[0] : undefined;
              if (
                frame.t === "submit" &&
                (op?.op === "history.undo" || op?.op === "history.redo")
              ) {
                // The fixture expands history into the same normalized wire shape as the service.
                link.send({
                  ...frame,
                  txn: {
                    ...frame.txn,
                    ops: [place("card", op.op === "history.undo" ? prior : 90)],
                  },
                });
              } else link.send(frame);
            },
            onMessage(listener) {
              return link.onMessage((frame) => {
                listener(
                  frame.t === "welcome"
                    ? { ...frame, capabilities: ["history", "offlineQueue"] }
                    : frame,
                );
              });
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  const history = a.history;
  if (!history) throw new Error("Missing negotiated history port");
  expect(history.undoTarget()).toBeNull();
  const notices: (string | null)[] = [];
  const off = history.subscribe(() => {
    notices.push(history.undoTarget());
  });

  const first = must(a.submit([place("card", 90)], { txnId: "edit" }));
  await h.flush((f) => f.t !== "ack");
  expect(history.undoTarget()).toBeNull();
  await h.flush();
  expect(await outcome(first)).toBe("applied");
  expect(history.undoTarget()).toBe("edit");

  h.remote([place("other", 100)]);
  await h.flush();
  expect(history.undoTarget()).toBe("edit");

  const undo = must(a.submit([{ op: "history.undo", txnId: "edit" }], { txnId: "undo" }));
  expect(a.snapshot().scene.nodes.find(({ id }) => id === "card")?.pose.x).toBe(90);
  expect(history.redoTarget()).toBeNull();
  await h.flush((f) => f.t !== "commit");
  expect(history.redoTarget()).toBeNull();
  await h.flush();
  expect(await outcome(undo)).toBe("applied");
  expect(a.snapshot().scene.nodes.find(({ id }) => id === "card")?.pose.x).toBe(prior);
  expect(history.undoTarget()).toBeNull();
  expect(history.redoTarget()).toBe("undo");

  const redo = must(a.submit([{ op: "history.redo", txnId: "undo" }], { txnId: "redo" }));
  await h.flush();
  expect(await outcome(redo)).toBe("applied");
  expect(a.snapshot().scene.nodes.find(({ id }) => id === "card")?.pose.x).toBe(90);
  expect(history.undoTarget()).toBe("redo");
  expect(history.redoTarget()).toBeNull();
  expect(seen.filter((frame) => frame.t === "submit").map(({ txn }) => txn.ops[0])).toEqual([
    place("card", 90),
    { op: "history.undo", txnId: "edit", expectedRevision: 1 },
    { op: "history.redo", txnId: "undo", expectedRevision: 2 },
  ]);
  expect(notices).toContain("edit");
  expect(notices).toContain("redo");
  off();
  h.restore(seed());
  await h.flush();
  expect(history.undoTarget()).toBeNull();
  expect(history.redoTarget()).toBeNull();
  await a.close();
});

type HistoryBody = HttpBodies["myHistoryResponse"];

function authorityHeads(revision: number, asOfSeq: number, txnId: string, epoch = 1): HistoryBody {
  return {
    boardId: "room",
    actorId: "a",
    epoch,
    asOfSeq,
    revision,
    undo: { kind: "target", txnId },
    redo: { kind: "unavailable", reason: "empty" },
  };
}

async function historyHarness(
  overrides: Pick<SharedAdapterOptions, "pendingStore" | "pendingTransactionLimit"> = {},
  h = setup(),
) {
  const options = h.options("a");
  const reads: {
    readonly signal: AbortSignal;
    readonly answer: (body: HistoryBody) => void;
  }[] = [];
  const frames: ClientFrame[] = [];
  let incoming: ((frame: ServerFrame) => void) | undefined;
  const a = must(
    await createSharedAdapter({
      ...options,
      ...overrides,
      getMyHistory: (boardId: string, signal: AbortSignal): Promise<Result<HistoryBody>> => {
        expect(boardId).toBe("room");
        return new Promise((resolve) => {
          reads.push({
            signal,
            answer: (body) => {
              resolve({ ok: true, value: body });
            },
          });
        });
      },
      transport: {
        connect(url) {
          const link = options.transport.connect(url);
          return {
            ...link,
            send(frame) {
              frames.push(frame);
              if (frame.t === "submit" && frame.txn.ops[0]?.op === "history.undo") return;
              link.send(frame);
            },
            onMessage(listener) {
              incoming = listener;
              return link.onMessage((frame) => {
                listener(
                  frame.t === "welcome"
                    ? { ...frame, capabilities: [...frame.capabilities, "history"] }
                    : frame,
                );
              });
            },
          };
        },
      },
    }).open({ boardId: "room" }),
  );
  await h.flush();
  return {
    h,
    a,
    reads,
    frames,
    answer: async (body: HistoryBody, index = reads.length - 1) => {
      const read = reads[index];
      if (!read) throw new Error("No history read");
      read.answer(body);
      await h.flush();
    },
    receive: (frame: ServerFrame) => {
      if (!incoming) throw new Error("No room connection");
      incoming(frame);
    },
  };
}

it.each(["undo", "redo"] as const)("C-06 T-07: %s occupies an outbox slot", async (action) => {
  const { a, answer } = await historyHarness({ pendingTransactionLimit: 1 });
  const head = { kind: "target", txnId: "confirmed" } as const;
  await answer({ ...authorityHeads(6, 0, head.txnId), [action]: head });
  const op = action === "undo" ? "history.undo" : "history.redo";
  must(a.submit([{ op, txnId: head.txnId }]));
  expect(a.outboxStatus()).toEqual({ pending: 1, full: true });
  expect(a.submit([place("card", 4)])).toMatchObject({ ok: false, problem: { code: "QUOTA" } });
  await a.close();
});

it("R-25 T-03: ready and own-actor commits refetch heads in another tab; unrelated commits do not", async () => {
  const { h, a, reads, answer } = await historyHarness();
  expect(reads).toHaveLength(1);
  expect(a.history?.undoTarget()).toBeNull();
  await answer(authorityHeads(3, 0, "already-confirmed"));
  expect(a.history?.undoTarget()).toBe("already-confirmed");
  h.remote([place("other", 5)]);
  await h.flush();
  expect(reads).toHaveLength(1);
  const second = await open(h, "a");
  await h.flush();
  const receipt = must(second.submit([place("card", 11)], { txnId: "same-actor-tab" }));
  await h.flush();
  expect(await outcome(receipt)).toBe("applied");
  expect(reads).toHaveLength(2);
  expect(a.history?.undoTarget()).toBeNull();
  await answer(authorityHeads(4, 2, "same-actor-tab"));
  expect(a.history?.undoTarget()).toBe("same-actor-tab");
  h.restore(seed());
  await h.flush();
  expect(reads).toHaveLength(3);
  await answer(authorityHeads(0, 0, "restored", 2));
  h.disconnect("a");
  expect(a.history?.undoTarget()).toBeNull();
  await h.reconnect();
  expect(reads).toHaveLength(4);
  await answer(authorityHeads(0, 0, "restored", 2));
  expect(a.history?.undoTarget()).toBe("restored");
  await h.advance(30_000);
  expect(reads).toHaveLength(4);
  await a.close();
  await second.close();
});

it("R-25 T-03: discards lower revisions and responses from another scope; waits for the room watermark", async () => {
  const fixture = await historyHarness();
  const { h, a, reads, answer, receive } = fixture;
  await answer(authorityHeads(8, 0, "original"));
  expect(a.history?.undoTarget()).toBe("original");

  const second = await open(h, "a");
  await h.flush();
  for (const [i, bad] of [
    [1, authorityHeads(7, 1, "older-revision")],
    [2, { ...authorityHeads(9, 2, "wrong-board"), boardId: "another" }],
    [3, { ...authorityHeads(9, 3, "wrong-actor"), actorId: "another" }],
    [4, authorityHeads(9, 4, "wrong-epoch", 2)],
  ] as const) {
    must(second.submit([place("card", i + 50)], { txnId: `tab-${String(i)}` }));
    await h.flush();
    await answer(bad);
    expect(a.history?.undoTarget()).toBeNull();
  }

  must(second.submit([place("card", 55)], { txnId: "tab-5" }));
  await h.flush();
  await answer(authorityHeads(9, 6, "future"));
  expect(a.history?.undoTarget()).toBeNull();
  h.remote([place("other", 90)]);
  await h.flush();
  expect(a.history?.undoTarget()).toBe("future");

  // An authoritative read ahead of the scene may arrive before a later own commit triggers a reload.
  must(second.submit([place("card", 70)], { txnId: "tab-7" }));
  await h.flush();
  await answer(authorityHeads(10, 10, "future-10"));
  must(second.submit([place("card", 80)], { txnId: "tab-8" }));
  await h.flush();
  await answer(authorityHeads(10, 9, "lower-watermark"));
  h.remote([place("other", 91)]);
  await h.flush();
  expect(a.history?.undoTarget()).toBeNull();

  must(second.submit([place("card", 90)], { txnId: "tab-10" }));
  await h.flush();
  const oldRead = reads.length - 1;
  receive({ t: "role.changed", role: "viewer" });
  expect(reads[oldRead]?.signal.aborted).toBe(true);
  await answer(authorityHeads(11, 10, "viewer-history"), oldRead);
  expect(a.history?.undoTarget()).toBeNull();
  receive({ t: "role.changed", role: "editor" });
  await answer(authorityHeads(11, 10, "promoted"));
  expect(a.history?.undoTarget()).toBe("promoted");
  await a.close();
  await second.close();
});

it("R-25 C-04: an authoritative target remains unavailable while this tab's outbox is unresolved", async () => {
  const { h, a, answer } = await historyHarness();
  await answer(authorityHeads(1, 0, "first"));
  expect(a.history?.undoTarget()).toBe("first");
  const receipt = must(a.submit([place("card", 21)], { txnId: "local-edit" }));
  await h.flush((frame) => frame.t !== "ack");
  const held = h.take((frame) => frame.t === "ack" && frame.txnId === "local-edit");
  await answer(authorityHeads(2, 1, "local-edit"));
  expect(a.history?.undoTarget()).toBeNull();
  expect(a.submit([{ op: "history.undo", txnId: "local-edit" }])).toMatchObject({ ok: false });
  held.deliver();
  await h.flush();
  expect(await outcome(receipt)).toBe("applied");
  expect(a.history?.undoTarget()).toBe("local-edit");
  await a.close();
});

it("R-25 T-03: reconnect keeps the last accepted revision for the same epoch", async () => {
  const { h, a, answer } = await historyHarness();
  await answer(authorityHeads(8, 0, "current"));
  expect(a.history?.undoTarget()).toBe("current");
  h.disconnect("a");
  await h.reconnect();
  await answer(authorityHeads(7, 0, "stale-on-reconnect"));
  expect(a.history?.undoTarget()).toBeNull();
  await a.close();
});

it("R-25 C-04: a conflicting history request refetches and settles without retrying", async () => {
  const { h, a, reads, frames, answer, receive } = await historyHarness();
  await answer(authorityHeads(19, 0, "first"));
  const receipt = must(a.submit([{ op: "history.undo", txnId: "first" }], { txnId: "attempt" }));
  expect(frames.at(-1)).toMatchObject({
    t: "submit",
    txn: { ops: [{ op: "history.undo", txnId: "first", expectedRevision: 19 }] },
  });
  const problem = {
    code: "CONFLICT" as const,
    message: "History changed. Refresh and try again.",
    requestId: "attempt",
    retryable: false,
  };
  receive({ t: "reject", txnId: "attempt", problem });
  expect(await receipt.settled).toEqual({ ok: false, problem });
  expect(reads).toHaveLength(2);
  expect(a.history?.undoTarget()).toBeNull();
  await answer(authorityHeads(20, 0, "new-target"));
  expect(a.history?.undoTarget()).toBe("new-target");
  await h.advance(30_000);
  expect(frames.filter(({ t }) => t === "submit")).toHaveLength(1);
  await a.close();
});

it("R-25 T-03 and T-06: a history ack refetches before the commit without exposing an expired head early", async () => {
  const { h, a, reads, answer, receive } = await historyHarness();
  await answer(authorityHeads(4, 0, "first"));
  const receipt = must(a.submit([{ op: "history.undo", txnId: "first" }], { txnId: "attempt" }));
  receive({ t: "ack", txnId: "attempt", epoch: 1, seq: 1, outcome: "noop" });
  expect(reads).toHaveLength(2);
  const expired = {
    ...authorityHeads(5, 1, "unused"),
    undo: { kind: "unavailable", reason: "expired" },
  } as const;
  await answer(expired);
  expect(a.history?.unavailableReason("undo")).toBeUndefined();
  receive({
    t: "commit",
    txnId: "attempt",
    epoch: 1,
    seq: 1,
    actor: { id: "a", name: "a" },
    at: 0,
    ops: [],
  });
  expect(await outcome(receipt)).toBe("noop");
  expect(reads).toHaveLength(3);
  await answer(expired);
  expect(a.history?.undoTarget()).toBeNull();
  expect(a.history?.unavailableReason("undo")).toBe("expired");
  await h.flush();
  await a.close();
});

it("R-25 T-03: reload resends an unresolved history request with its original wire payload", async () => {
  const stored = createMemoryPendingStore();
  const pendingStore: PendingStore = {
    ...stored,
    async load(scope) {
      const result = await stored.load(scope);
      if (!result.ok) return result;
      return {
        ok: true,
        value: {
          ...result.value,
          // The browser's PendingStore keeps the description at the record level.
          pending: result.value.pending.map((record) => ({
            ...record,
            txn: {
              boardId: record.txn.boardId,
              epoch: record.txn.epoch,
              baseSeq: record.txn.baseSeq,
              id: record.txn.id,
              ops: record.txn.ops,
            },
          })),
        },
      };
    },
  };
  const first = await historyHarness({ pendingStore });
  await first.answer(authorityHeads(12, 0, "original-target"));
  must(
    first.a.submit([{ op: "history.undo", txnId: "original-target" }], {
      txnId: "unresolved-undo",
      description: "Undo",
    }),
  );
  await first.h.flush();
  const initial = first.frames.find(({ t }) => t === "submit");
  expect(initial).toMatchObject({
    t: "submit",
    txn: {
      id: "unresolved-undo",
      description: "Undo",
      ops: [{ op: "history.undo", txnId: "original-target", expectedRevision: 12 }],
    },
  });
  await first.a.close();
  const reopened = await historyHarness({ pendingStore }, first.h);
  expect(reopened.frames.find(({ t }) => t === "submit")).toEqual(initial);
  await reopened.a.close();
});

it.each(["saved", "failed"] as const)(
  "D-03: reload fences submissions until the offline outbox is %s",
  async (outcome) => {
    const h = setup(),
      store = createMemoryPendingStore();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const adapter = createSharedAdapter({
      ...h.options("a"),
      pendingStore: {
        ...store,
        async queue(scope, entry) {
          await gate;
          if (outcome === "failed") throw new Error("disk full");
          return store.queue(scope, entry);
        },
      },
    });
    const a = must(await adapter.open({ boardId: "room" }));
    await h.flush();
    h.disconnect("a");
    must(a.submit([add("retained")]));
    const controller = new AbortController();
    const saving = a.prepareReload!(controller.signal);
    expect(a.submit([add("late")]).ok).toBe(false);
    expect(must(await store.load({ boardId: "room", actorId: "a" })).pending).toHaveLength(0);
    release();
    expect((await saving).ok).toBe(outcome === "saved");
    expect(h.sent).toHaveLength(0);
    await a.close();
    if (outcome === "saved") {
      const restored = must(await adapter.open({ boardId: "room" }));
      await h.flush();
      expect(has(restored, "retained")).toBe(true);
      await restored.close();
    }
  },
);
