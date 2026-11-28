import type { Id, Op, Scene, TextAddress } from "@blanco/model";
import type { Change, Session } from "./contracts";

/** Minimal test-runner interface so the contract suite has no runtime dependency on Vitest. [draft] */
export interface ContractTest {
  describe(name: string, body: () => void): void;
  it(name: string, body: () => Promise<void> | void): void;
  expect: (value: unknown) => {
    toBe(v: unknown): void;
    toEqual(v: unknown): void;
  };
}

/** A valid change against a seeded scene and a predicate checking its effect. [draft] */
export interface ValidChange {
  readonly ops: readonly Op[];
  applied(after: Scene): boolean;
}

/** Adapter-supplied harness for running the shared session contract suite. [draft] */
export interface ContractHarness {
  /** Opens a fresh board seeded with `scene`. Each call is independent. */
  open(scene: Scene): Promise<Session>;
  /** A valid transaction against `scene`: changes one existing node. */
  validChange(scene: Scene): ValidChange;
  /** A transaction the adapter must reject (for example a field the rules forbid). */
  rejectedOps(scene: Scene): readonly Op[];
  /** A small scene with at least two root nodes. */
  seed(): Scene;
  /** Address of a writable text field on `scene` for text-binding tests. */
  textAddress(scene: Scene): TextAddress;
  /** Waits until everything submitted so far has settled. */
  settle(session: Session): Promise<void>;
}

function opTargetIds(ops: readonly Op[]): readonly Id[] {
  const ids: Id[] = [];
  for (const op of ops) {
    if ("id" in op) {
      ids.push(op.id);
    } else if (op.op === "node.add") {
      ids.push(op.node.id);
    }
  }
  return ids;
}

/**
 * Shared session behaviour contract every adapter must satisfy (product p12, arch p8, p11).
 *
 * Hard rule 8 ("Saved" and "Synced" appear only after durable persistence or server `ack`) is
 * **not** testable here without the adapter's backing store; each adapter must verify it in its
 * own persistence/durability tests. [draft]
 */
export function defineAdapterContract(
  name: string,
  harness: ContractHarness,
  t: ContractTest,
): void {
  t.describe(name, () => {
    t.it(
      "arch p8: submit returns at once; receipt.affected names the changed node; settled resolves ok with an outcome",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        try {
          const change = harness.validChange(scene);
          t.expect(change.applied(session.snapshot().scene)).toBe(false);
          const expectedIds = opTargetIds(change.ops);
          const res = session.submit(change.ops, { description: "contract valid submit" });
          t.expect(res.ok).toBe(true);
          if (!res.ok) return;

          for (const id of expectedIds) {
            t.expect(res.value.affected.includes(id)).toBe(true);
          }
          await harness.settle(session);
          const settled = await res.value.settled;
          t.expect(settled.ok).toBe(true);
          if (!settled.ok) return;
          t.expect(settled.value.outcome === "applied" || settled.value.outcome === "partial").toBe(
            true,
          );
          t.expect(change.applied(session.snapshot().scene)).toBe(true);
        } finally {
          await session.close();
        }
      },
    );

    t.it("arch p8: snapshot taken before submit is unchanged afterwards", async () => {
      const scene = harness.seed();
      const session = await harness.open(scene);
      try {
        const change = harness.validChange(scene);
        const before = session.snapshot();
        t.expect(change.applied(before.scene)).toBe(false);
        const beforeJson = JSON.stringify(before);
        const res = session.submit(change.ops);
        t.expect(res.ok).toBe(true);
        t.expect(JSON.stringify(before)).toBe(beforeJson);

        await harness.settle(session);
        t.expect(JSON.stringify(before)).toBe(beforeJson);
        t.expect(change.applied(session.snapshot().scene)).toBe(true);
      } finally {
        await session.close();
      }
    });

    t.it(
      "arch p8: subscribe reports local change with affected id and cleanup stops notifications safely",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        try {
          const change = harness.validChange(scene);
          t.expect(change.applied(session.snapshot().scene)).toBe(false);
          const events: Change[] = [];
          const cleanup = session.subscribe((event) => {
            events.push(event);
          });

          const first = session.submit(change.ops);
          t.expect(first.ok).toBe(true);
          await harness.settle(session);
          t.expect(change.applied(session.snapshot().scene)).toBe(true);

          t.expect(events.length > 0).toBe(true);
          const firstLocal = events.find((e) => e.source === "local");
          t.expect(firstLocal !== undefined).toBe(true);
          if (first.ok && firstLocal) {
            for (const id of first.value.affected) {
              t.expect(firstLocal.affected.includes(id)).toBe(true);
            }
          }

          cleanup();
          const countAfterCleanup = events.length;
          const second = session.submit(change.ops);
          t.expect(second.ok).toBe(true);
          await harness.settle(session);

          t.expect(events.length).toBe(countAfterCleanup);
          cleanup();
        } finally {
          await session.close();
        }
      },
    );

    t.it("arch p8: seq never decreases and pendingIds is empty once settled", async () => {
      const scene = harness.seed();
      const session = await harness.open(scene);
      try {
        const change = harness.validChange(scene);
        t.expect(change.applied(session.snapshot().scene)).toBe(false);
        const seq0 = session.snapshot().seq;
        const res = session.submit(change.ops);
        t.expect(res.ok).toBe(true);
        const seq1 = session.snapshot().seq;
        t.expect(seq1 >= seq0).toBe(true);

        await harness.settle(session);
        const settledSnapshot = session.snapshot();
        t.expect(settledSnapshot.seq >= seq1).toBe(true);
        t.expect(settledSnapshot.pendingIds).toEqual([]);
        t.expect(change.applied(settledSnapshot.scene)).toBe(true);
      } finally {
        await session.close();
      }
    });

    t.it(
      "hard rule 9: resubmitting same txnId with same ops has one effect; different ops settle with ID_REUSE",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        try {
          const change = harness.validChange(scene);
          t.expect(change.applied(session.snapshot().scene)).toBe(false);
          const txnId = "contract-idempotency-1";
          const first = session.submit(change.ops, { txnId });
          t.expect(first.ok).toBe(true);
          if (!first.ok) return;

          await harness.settle(session);
          const s1 = await first.value.settled;
          t.expect(s1.ok).toBe(true);
          if (!s1.ok) return;
          t.expect(change.applied(session.snapshot().scene)).toBe(true);

          const seqAfterFirst = session.snapshot().seq;
          const sceneAfterFirst = JSON.stringify(session.snapshot().scene);

          const retry = session.submit(change.ops, { txnId });
          t.expect(retry.ok).toBe(true);
          if (retry.ok) {
            await harness.settle(session);
            const s2 = await retry.value.settled;
            t.expect(s2.ok).toBe(true);
            if (s2.ok) {
              t.expect(s2.value.seq).toBe(s1.value.seq);
              t.expect(s2.value.outcome).toBe(s1.value.outcome);
            }
          }
          t.expect(session.snapshot().seq).toBe(seqAfterFirst);
          t.expect(JSON.stringify(session.snapshot().scene)).toBe(sceneAfterFirst);

          const differentOps = harness.rejectedOps(scene);
          const reuse = session.submit(differentOps, { txnId });
          if (!reuse.ok) {
            t.expect(reuse.problem.code).toBe("ID_REUSE");
          } else {
            await harness.settle(session);
            const s3 = await reuse.value.settled;
            t.expect(s3.ok).toBe(false);
            if (!s3.ok) {
              t.expect(s3.problem.code).toBe("ID_REUSE");
            }
          }
        } finally {
          await session.close();
        }
      },
    );

    t.it(
      "hard rule 9: retrying same txnId before first settles uses one settlement seq",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        try {
          const change = harness.validChange(scene);
          t.expect(change.applied(session.snapshot().scene)).toBe(false);
          const txnId = "contract-inflight-1";
          const first = session.submit(change.ops, { txnId });
          const retry = session.submit(change.ops, { txnId });
          t.expect(first.ok).toBe(true);
          t.expect(retry.ok).toBe(true);
          if (!first.ok || !retry.ok) return;

          await harness.settle(session);
          const s1 = await first.value.settled;
          const s2 = await retry.value.settled;
          t.expect(s1.ok).toBe(true);
          t.expect(s2.ok).toBe(true);
          if (!s1.ok || !s2.ok) return;

          t.expect(s2.value.seq).toBe(s1.value.seq);
          t.expect(session.snapshot().seq).toBe(s1.value.seq);
          t.expect(session.snapshot().pendingIds).toEqual([]);
          t.expect(change.applied(session.snapshot().scene)).toBe(true);
        } finally {
          await session.close();
        }
      },
    );

    t.it(
      "arch p11: rejected transaction leaves snapshot unchanged and settles ok false with problem",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        try {
          const seqBefore = session.snapshot().seq;
          const beforeJson = JSON.stringify(session.snapshot().scene);
          const res = session.submit(harness.rejectedOps(scene));
          if (!res.ok) {
            t.expect(typeof res.problem.code).toBe("string");
          } else {
            await harness.settle(session);
            const settled = await res.value.settled;
            t.expect(settled.ok).toBe(false);
            if (!settled.ok) {
              t.expect(typeof settled.problem.code).toBe("string");
            }
          }
          await harness.settle(session);
          t.expect(session.snapshot().seq).toBe(seqBefore);
          t.expect(JSON.stringify(session.snapshot().scene)).toBe(beforeJson);
          t.expect(session.snapshot().pendingIds).toEqual([]);
        } finally {
          await session.close();
        }
      },
    );

    t.it(
      "arch p8: close twice is safe and submit after close returns ok false with UNAVAILABLE",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        await session.close();
        await session.close();
        const res = session.submit(harness.validChange(scene).ops);
        t.expect(res.ok).toBe(false);
        if (!res.ok) {
          t.expect(res.problem.code).toBe("UNAVAILABLE");
        }
      },
    );

    t.it(
      "arch p11: presence is defined if and only if capabilities includes presence",
      async () => {
        const session = await harness.open(harness.seed());
        try {
          const hasCapability = session.capabilities.includes("presence");
          t.expect(session.presence !== undefined).toBe(hasCapability);
        } finally {
          await session.close();
        }
      },
    );

    t.it(
      "arch p8: text(at).replace over the whole field changes read() and snapshot text",
      async () => {
        const scene = harness.seed();
        const session = await harness.open(scene);
        const at = harness.textAddress(scene);
        const binding = session.text(at);
        try {
          const before = binding.read();
          const fromAnchor = binding.anchorAt(0);
          const toAnchor = binding.anchorAt(before.length);
          const res = binding.replace(fromAnchor, toAnchor, "contract-updated");
          t.expect(res.ok).toBe(true);

          await harness.settle(session);
          t.expect(binding.read()).toBe("contract-updated");
          if ("nodeId" in at) {
            const node = session.snapshot().scene.nodes.find((n) => n.id === at.nodeId);
            t.expect(node !== undefined).toBe(true);
            if (node) {
              const key = at.partId !== undefined ? `${at.partId}/${at.field}` : at.field;
              t.expect(node.texts[key]).toBe("contract-updated");
            }
          }
        } finally {
          binding.release();
          await session.close();
        }
      },
    );
  });
}
