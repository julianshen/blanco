import { describe, expect, expectTypeOf, it } from "vitest";
import type {
  Actor,
  Capability,
  Cleanup,
  Op,
  ProblemCode,
  Result,
  Scene,
  SceneNode,
  TextAddress,
} from "@blanco/model";
import { defineAdapterContract, type ContractHarness, type ContractTest } from "./contract";
import type {
  AssetPort,
  Change,
  PresencePort,
  Receipt,
  Session,
  SessionStatus,
  Settlement,
  Snapshot,
  SubmitOptions,
  TextBinding,
} from "./contracts";

interface FakeFaults {
  readonly mutateSnapshotInPlace?: boolean;
  readonly ignoreIdempotency?: boolean;
  readonly reapplySettledRetry?: boolean;
  readonly newSeqOnInflightRetry?: boolean;
  readonly ackWithoutApplying?: boolean;
  readonly advanceSeqOnReject?: boolean;
  readonly allowSubmitAfterClose?: boolean;
  readonly omitPresencePort?: boolean;
}

function cloneScene(scene: Scene): Scene {
  return JSON.parse(JSON.stringify(scene)) as Scene;
}

function textKeyFor(at: TextAddress): string {
  if ("edgeId" in at) return at.field;
  return at.partId !== undefined ? `${at.partId}/${at.field}` : at.field;
}

function createFakeSession(initialScene: Scene, faults: FakeFaults = {}): Session {
  let scene = cloneScene(initialScene);
  let seq = 1;
  let closed = false;
  let nextTxnCounter = 0;
  const pending = new Map<string, Promise<void>>();
  const receipts = new Map<
    string,
    { readonly digest: string; readonly settlement: Result<Settlement> }
  >();
  const listeners = new Set<(change: Change) => void>();
  const statusListeners = new Set<(status: SessionStatus) => void>();

  const capabilities: readonly Capability[] = ["history", "presence", "export"];

  const makeSnapshot = (): Snapshot => ({
    scene: faults.mutateSnapshotInPlace ? scene : cloneScene(scene),
    epoch: 0,
    seq,
    pendingIds: [...pending.keys()],
  });

  const problem = (code: ProblemCode, message: string): Result<never> => ({
    ok: false,
    problem: { code, requestId: "fake-req", retryable: false, message },
  });

  const applyOp = (op: Op): boolean => {
    if (op.op === "field.set" && op.target === "node") {
      if (op.path.includes("forbidden")) {
        return false;
      }
      const targetNode = scene.nodes.find((n) => n.id === op.id);
      if (!targetNode) return false;
      const key = op.path[0];
      if (!key) return false;
      if (faults.mutateSnapshotInPlace) {
        (targetNode.props as Record<string, unknown>)[key] = op.value;
      } else {
        scene = {
          ...scene,
          nodes: scene.nodes.map((n): SceneNode =>
            n.id === op.id ? { ...n, props: { ...n.props, [key]: op.value } } : n,
          ),
        };
      }
      return true;
    }
    if (op.op === "text.replaceIf") {
      if ("nodeId" in op.at) {
        const targetId = op.at.nodeId;
        const key = textKeyFor(op.at);
        scene = {
          ...scene,
          nodes: scene.nodes.map((n): SceneNode =>
            n.id === targetId ? { ...n, texts: { ...n.texts, [key]: op.text } } : n,
          ),
        };
        return true;
      }
    }
    return false;
  };

  const submit = (ops: readonly Op[], options?: SubmitOptions): Result<Receipt> => {
    if (closed && !faults.allowSubmitAfterClose) {
      return problem("UNAVAILABLE", "Session closed");
    }
    const txnId = options?.txnId ?? `fake-txn-${String(++nextTxnCounter)}`;
    const digest = JSON.stringify(ops);
    const existing = !faults.ignoreIdempotency ? receipts.get(txnId) : undefined;
    if (existing) {
      if (existing.digest !== digest) {
        return problem("ID_REUSE", "Transaction ID reused with different operations");
      }
      if (faults.newSeqOnInflightRetry && pending.has(txnId)) {
        seq += 1;
        return {
          ok: true,
          value: {
            txnId,
            affected: [],
            local: "persisted",
            settled: Promise.resolve({
              ok: true,
              value: { seq, epoch: 0, outcome: "applied", skipped: [] },
            }),
          },
        };
      }
      if (faults.reapplySettledRetry && !pending.has(txnId)) {
        seq += 1;
        return {
          ok: true,
          value: {
            txnId,
            affected: [],
            local: "persisted",
            settled: Promise.resolve(existing.settlement),
          },
        };
      }
      return {
        ok: true,
        value: {
          txnId,
          affected: [],
          local: "persisted",
          settled: Promise.resolve(existing.settlement),
        },
      };
    }

    const affected = ops.flatMap((op) => {
      if ("id" in op) return [op.id];
      if (op.op === "text.replaceIf" && "nodeId" in op.at) return [op.at.nodeId];
      return [];
    });

    const beforeScene = cloneScene(scene);
    let allApplied = true;
    if (!faults.ackWithoutApplying) {
      for (const op of ops) {
        if (!applyOp(op)) {
          allApplied = false;
          break;
        }
      }
    }

    if (!allApplied) {
      scene = beforeScene;
      if (faults.advanceSeqOnReject) {
        seq += 1;
      }
      const rejection = problem("RULE_VIOLATION", "Rejected operation");
      receipts.set(txnId, { digest, settlement: rejection });
      return {
        ok: true,
        value: {
          txnId,
          affected,
          local: "volatile",
          settled: Promise.resolve(rejection),
        },
      };
    }

    seq += 1;
    const settlement: Result<Settlement> = {
      ok: true,
      value: { seq, epoch: 0, outcome: "applied", skipped: [] },
    };
    receipts.set(txnId, { digest, settlement });

    const settledPromise = Promise.resolve().then(() => {
      pending.delete(txnId);
      return settlement;
    });
    pending.set(
      txnId,
      settledPromise.then(() => undefined),
    );

    const change: Change = {
      source: "local",
      affected,
      snapshot: makeSnapshot(),
    };
    for (const listener of [...listeners]) {
      listener(change);
    }

    return {
      ok: true,
      value: {
        txnId,
        affected,
        local: "persisted",
        settled: settledPromise,
      },
    };
  };

  const assets: AssetPort = {
    stage: () => Promise.resolve(problem("UNAVAILABLE", "Not used")),
    status: () => "unavailable",
    retry: () => Promise.resolve(problem("UNAVAILABLE", "Not used")),
    read: () => Promise.resolve(problem("UNAVAILABLE", "Not used")),
  };

  const presence: PresencePort | undefined = faults.omitPresencePort
    ? undefined
    : {
        set: (): Result<void> => ({ ok: true, value: undefined }),
        subscribe: (): Cleanup => () => undefined,
      };

  return {
    boardId: scene.id,
    role: "editor",
    capabilities,
    snapshot: makeSnapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: () => (closed ? { kind: "closed" } : { kind: "local", durable: true }),
    subscribeStatus(listener) {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    submit,
    text(at): TextBinding {
      const read = (): string => {
        if ("edgeId" in at) return "";
        const n = scene.nodes.find((item) => item.id === at.nodeId);
        return n?.texts[textKeyFor(at)] ?? "";
      };
      return {
        at,
        read,
        anchorAt: (index) => String(index),
        indexOf: (anchor) => Number(anchor),
        replace(_fromAnchor, _toAnchor, text) {
          return submit([{ op: "text.replaceIf", at, expectedHash: "fake", text }]);
        },
        subscribe: (): Cleanup => () => undefined,
        release: () => undefined,
      };
    },
    assets,
    ...(presence ? { presence } : {}),
    close() {
      closed = true;
      return Promise.resolve();
    },
  };
}

function makeHarness(faults: FakeFaults = {}): ContractHarness {
  const settlePending = async (_session: Session): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    seed: () => ({
      format: "blanco",
      version: 1,
      id: "board-contract",
      title: "Contract Board",
      nodes: [
        {
          id: "n1",
          type: "blanco.kanban.card",
          v: 1,
          parentId: null,
          order: "h",
          pose: { x: 0, y: 0, w: 120, h: 60, r: 0 },
          props: { status: "todo" },
          texts: { title: "Initial" },
          assetIds: [],
        },
        {
          id: "n2",
          type: "blanco.kanban.card",
          v: 1,
          parentId: null,
          order: "q",
          pose: { x: 150, y: 0, w: 120, h: 60, r: 0 },
          props: { status: "doing" },
          texts: { title: "Second" },
          assetIds: [],
        },
      ],
      edges: [],
      assets: [],
    }),
    open: (s) => Promise.resolve(createFakeSession(s, faults)),
    validChange: (s) => {
      const targetId = s.nodes[0]?.id ?? "n1";
      return {
        ops: [
          {
            op: "field.set",
            target: "node",
            id: targetId,
            path: ["status"],
            value: "done",
          },
        ],
        applied: (after) => after.nodes.find((n) => n.id === targetId)?.props["status"] === "done",
      };
    },
    rejectedOps: (s) => [
      {
        op: "field.set",
        target: "node",
        id: s.nodes[0]?.id ?? "n1",
        path: ["forbidden"],
        value: "nope",
      },
    ],
    textAddress: (s) => ({
      nodeId: s.nodes[0]?.id ?? "n1",
      field: "title",
    }),
    settle: settlePending,
  };
}

const vitestAdapter: ContractTest = {
  describe,
  it,
  expect: (value: unknown) => ({
    toBe: (v: unknown) => {
      expect(value).toBe(v);
    },
    toEqual: (v: unknown) => {
      expect(value).toEqual(v);
    },
  }),
};

defineAdapterContract("fake session contract", makeHarness(), vitestAdapter);

async function runContractCollectFailures(harness: ContractHarness): Promise<readonly string[]> {
  const tests: { readonly name: string; readonly body: () => Promise<void> | void }[] = [];
  const collector: ContractTest = {
    describe: (_name, body) => {
      body();
    },
    it: (name, body) => {
      tests.push({ name, body });
    },
    expect: (value: unknown) => ({
      toBe: (v: unknown) => {
        if (!Object.is(value, v)) {
          throw new Error(`Expected ${String(value)} toBe ${String(v)}`);
        }
      },
      toEqual: (v: unknown) => {
        if (JSON.stringify(value) !== JSON.stringify(v)) {
          throw new Error(`Expected ${JSON.stringify(value)} toEqual ${JSON.stringify(v)}`);
        }
      },
    }),
  };

  defineAdapterContract("broken", harness, collector);
  const failed: string[] = [];
  for (const testCase of tests) {
    try {
      await testCase.body();
    } catch {
      failed.push(testCase.name);
    }
  }
  return failed;
}

describe("deliberately broken fakes fail their targeted contract cases", () => {
  it("detects snapshot mutation in place", async () => {
    const failed = await runContractCollectFailures(makeHarness({ mutateSnapshotInPlace: true }));
    expect(failed).toContain("arch p8: snapshot taken before submit is unchanged afterwards");
  });

  it("detects missing txnId idempotency and ID_REUSE enforcement", async () => {
    const failed = await runContractCollectFailures(makeHarness({ ignoreIdempotency: true }));
    expect(failed).toContain(
      "hard rule 9: resubmitting same txnId with same ops has one effect; different ops settle with ID_REUSE",
    );
  });

  it("detects settled retry advancing snapshot().seq even when receipt seq matches", async () => {
    const failed = await runContractCollectFailures(makeHarness({ reapplySettledRetry: true }));
    expect(failed).toContain(
      "hard rule 9: resubmitting same txnId with same ops has one effect; different ops settle with ID_REUSE",
    );
  });

  it("detects in-flight retry assigning a second settlement seq before first settles", async () => {
    const failed = await runContractCollectFailures(makeHarness({ newSeqOnInflightRetry: true }));
    expect(failed).toContain(
      "hard rule 9: retrying same txnId before first settles uses one settlement seq",
    );
  });

  it("detects submit succeeding after close()", async () => {
    const failed = await runContractCollectFailures(makeHarness({ allowSubmitAfterClose: true }));
    expect(failed).toContain(
      "arch p8: close twice is safe and submit after close returns ok false with UNAVAILABLE",
    );
  });

  it("detects missing presence port when capability is declared", async () => {
    const failed = await runContractCollectFailures(makeHarness({ omitPresencePort: true }));
    expect(failed).toContain(
      "arch p11: presence is defined if and only if capabilities includes presence",
    );
  });

  it("detects acknowledging a valid change without applying it", async () => {
    const failed = await runContractCollectFailures(makeHarness({ ackWithoutApplying: true }));
    expect(failed).toContain(
      "arch p8: submit returns at once; receipt.affected names the changed node; settled resolves ok with an outcome",
    );
  });

  it("detects a rejected transaction advancing snapshot().seq", async () => {
    const failed = await runContractCollectFailures(makeHarness({ advanceSeqOnReject: true }));
    expect(failed).toContain(
      "arch p11: rejected transaction leaves snapshot unchanged and settles ok false with problem",
    );
  });
});

it("TASK-60: Change accepts plain optional actor and history attribution", () => {
  expectTypeOf<Change["attribution"]>().toEqualTypeOf<
    { readonly actor: Actor; readonly description?: string } | undefined
  >();
});
