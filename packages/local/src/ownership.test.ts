import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import type { Op, Result } from "@blanco/model";
import { createRuleSet } from "@blanco/rules";
import type { ShapeDefinition } from "@blanco/rules";
import { createLocalAdapter } from "./adapter";
import type { LocalBackend, LocalClock } from "./backend";
import { createIndexedDbBackend } from "./idb-backend";
import { createMemoryBackend } from "./memory-backend";
import { webLocksOwnership, type TabOwnership } from "./ownership";

function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.problem.message);
  return r.value;
}

function makeRules() {
  const shape: ShapeDefinition = {
    type: "test.card",
    v: 1,
    defaults: () => ({
      pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
      props: {},
      texts: {},
    }),
    validate: () => [],
    migrateOne: (n, from) => ({ ok: true, value: { ...n, v: from + 1 } }),
    geometry: { bounds: (n) => n.pose, hitTest: () => true, ports: () => [] },
    accessibleName: (n) => n.id,
    fieldAccess: () => "writable",
  };
  return unwrap(
    createRuleSet({
      shapes: [shape],
      rules: [
        {
          pluginId: "test",
          version: "1",
          authorizeAndExpand: () => ({
            ok: true,
            value: { ops: [], privateWrites: [], warnings: [] },
          }),
          validateFinal: () => [],
          onTargetRemoved: () => "free-endpoint",
        },
      ],
    }),
  );
}

function makeClock(): LocalClock {
  let now = 1000;
  return {
    now: () => now++,
    every: () => () => undefined,
  };
}

function addNodeOp(id: string): Op[] {
  return [
    {
      op: "node.add",
      node: {
        id,
        type: "test.card",
        v: 1,
        parentId: null,
        order: id,
        pose: { x: 0, y: 0, w: 10, h: 10, r: 0 },
        props: {},
        texts: {},
        assetIds: [],
      },
    },
  ];
}

function makeFakeOwnership(): {
  ownership: TabOwnership;
  held: () => boolean;
} {
  let active = false;
  return {
    held: () => active,
    ownership: {
      claim: (_boardId, options) => {
        if (active) {
          return Promise.resolve(null);
        }
        if (!options.wait) {
          active = true;
          return Promise.resolve({
            release: () => {
              active = false;
            },
          });
        }
        return Promise.resolve(null);
      },
    },
  };
}

describe("TASK-18 TabOwnership and Web Locks", () => {
  for (const [label, createBackend] of [
    ["memory", () => createMemoryBackend()],
    ["indexeddb", () => createIndexedDbBackend({ factory: new IDBFactory() })],
  ] as const) {
    it(`${label}: claim succeeds on unexpired lease -> takeover with higher token; failed claim -> read-only; stale writer fenced`, async () => {
      const backend: LocalBackend = createBackend();
      const clock = makeClock();
      const rules = makeRules();
      const fake = makeFakeOwnership();

      // Tab A opens and writes node "a", then loses ownership without releasing IndexedDB lease (simulating reload/crash)
      let releaseA: (() => void) | undefined;
      const ownershipA: TabOwnership = {
        claim: async (boardId, options) => {
          const handle = await fake.ownership.claim(boardId, options);
          if (handle) {
            releaseA = () => {
              handle.release();
            };
          }
          return handle;
        },
      };

      const tabA = unwrap(
        await createLocalAdapter({
          backend,
          clock,
          actorId: "owner",
          tabId: "tab-A",
          rules,
          ownership: ownershipA,
        }).open({ boardId: "board" }),
      );
      expect(tabA.status()).toEqual({ kind: "local", durable: true });
      unwrap(await unwrap(tabA.submit(addNodeOp("a"))).settled);

      // While Tab A still holds ownership, Tab B fails claim and opens read-only
      const tabBReadOnly = unwrap(
        await createLocalAdapter({
          backend,
          clock,
          actorId: "owner",
          tabId: "tab-B-ro",
          rules,
          ownership: fake.ownership,
        }).open({ boardId: "board" }),
      );
      expect(tabBReadOnly.status()).toEqual({ kind: "read-only", reason: "lease" });
      await tabBReadOnly.close();

      // Release Tab A's lock directly (simulating browser unload releasing Web Lock before IDB releaseLease)
      releaseA?.();

      // Tab B claims lock and takes over unexpired IDB lease with higher token
      const tabB = unwrap(
        await createLocalAdapter({
          backend,
          clock,
          actorId: "owner",
          tabId: "tab-B",
          rules,
          ownership: fake.ownership,
        }).open({ boardId: "board" }),
      );
      expect(tabB.status()).toEqual({ kind: "local", durable: true });
      unwrap(await unwrap(tabB.submit(addNodeOp("b"))).settled);

      // Stale Tab A's next write fails with UNAVAILABLE and rolls back
      const staleReceipt = unwrap(tabA.submit(addNodeOp("stale")));
      const staleSettled = await staleReceipt.settled;
      expect(staleSettled.ok).toBe(false);
      if (!staleSettled.ok) expect(staleSettled.problem.code).toBe("UNAVAILABLE");
      expect(tabA.snapshot().scene.nodes.some((n) => n.id === "stale")).toBe(false);

      await tabB.close();
      expect(fake.held()).toBe(false);
      await tabA.close();
    });
  }

  it("webLocksOwnership uses ifAvailable when wait=false and releases on release()", async () => {
    let held = false;
    const request = vi.fn(
      (
        _name: string,
        opts: LockOptions,
        cb: (lock: Lock | null) => Promise<void> | void,
      ): Promise<void> => {
        if (opts.ifAvailable && held) {
          return Promise.resolve(cb(null));
        }
        held = true;
        return Promise.resolve(cb({ name: "blanco:board:b1", mode: "exclusive" })).finally(() => {
          held = false;
        });
      },
    );
    const ownership = webLocksOwnership({ request } as unknown as LockManager);
    const h1 = await ownership.claim("b1", { wait: false });
    expect(h1).not.toBeNull();
    const h2 = await ownership.claim("b1", { wait: false });
    expect(h2).toBeNull();
    h1?.release();
    await Promise.resolve();
    const h3 = await ownership.claim("b1", { wait: false });
    expect(h3).not.toBeNull();
    h3?.release();
  });
});
