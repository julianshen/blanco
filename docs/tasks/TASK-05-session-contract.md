# TASK-05: the adapter contract suite in `packages/session`

Write directory: `packages/session/src/`. Depends on `@blanco/model` only.

Read: `docs/specs/architecture.md` "SDK contract", "Adapters"; `docs/specs/acceptance.md` T-03;
`docs/specs/contracts.md` "Capabilities"; `packages/session/src/contracts.ts`; `CLAUDE.md` hard
rules 4, 8 and 9.

Product p12 requires session behaviour to be identical for every adapter. This task writes that
behaviour down once, as a suite every adapter runs. No adapter is written here.

## Shape

```ts
export interface ContractTest {
  describe(name: string, body: () => void): void;
  it(name: string, body: () => Promise<void> | void): void;
  expect: (value: unknown) => {
    toBe(v: unknown): void;
    toEqual(v: unknown): void; /* the subset you use */
  };
}
export interface ContractHarness {
  /** Opens a fresh board seeded with `scene`. Each call is independent. */
  open(scene: Scene): Promise<Session>;
  /** A valid transaction against `scene`: changes one existing node. */
  validOps(scene: Scene): readonly Op[];
  /** A transaction the adapter must reject (for example a field the rules forbid). */
  rejectedOps(scene: Scene): readonly Op[];
  /** A small scene with at least two root nodes. */
  seed(): Scene;
  /** Waits until everything submitted so far has settled. */
  settle(session: Session): Promise<void>;
}
export function defineAdapterContract(
  name: string,
  harness: ContractHarness,
  t: ContractTest,
): void;
```

The suite must not import `vitest` (this is runtime package code). Define `ContractTest` with
only the matchers you use. Test `defineAdapterContract` itself in `src/contract.test.ts` by running
it against a tiny in-test fake session that you write in the test file, plus at least three
deliberately broken fakes that each must make a specific case fail.

## Cases (each an `it` whose name starts with the ID)

- arch p8: `submit` returns at once; `receipt.affected` names the changed node; `settled`
  resolves `ok` with an `outcome`.
- arch p8: a snapshot taken before a submit is unchanged afterwards (immutability).
- arch p8: `subscribe` reports the change with `source: "local"` and the affected id; after its
  cleanup is called no further change arrives; calling the cleanup twice is safe (hard rule 4).
- arch p8: `seq` never decreases; `pendingIds` is empty once settled.
- hard rule 9: submitting the same ops twice with the same `txnId` has one effect; the same
  `txnId` with different ops settles with `ID_REUSE`.
- arch p11: a rejected transaction leaves the snapshot as it was and settles `ok: false` with the
  problem.
- arch p8: `close` twice is safe; `submit` after close returns `ok: false` with `UNAVAILABLE`.
- arch p11: `presence` is defined if and only if `capabilities` includes `presence`.
- arch p8: `text(at).replace` over the whole field changes `read()` and the snapshot's text.
- hard rule 8 is **not** testable here without the store; leave it to each adapter's own tests
  and say so in the suite's doc comment.

Record any case the contracts cannot express under "Contract problems" in your report.

## Review ruling (coordinator)

1. **Hard rule 9 must observe the effect, not only the receipt.** After the retry settles,
   `snapshot().seq` equals the value it had before the retry (the head did not advance), and the
   scene is unchanged. Add a second case where the retry is submitted **before** the first
   settles (the dropped-ack case): exactly one settlement `seq` is used by both receipts.
2. **The harness names the text field.** Add `textAddress(scene): TextAddress` to
   `ContractHarness` and use it; remove the heuristic.
3. Add a broken fake for each of these two cases that the suite must catch.

## Review ruling 2 (after verification)

From `reports/TASK-05-verify-opencode.md`:

- **TSV-01, fix.** Replace `validOps(scene)` with
  `validChange(scene): { ops: readonly Op[]; applied(after: Scene): boolean }`. Every case that
  submits a valid change asserts `applied(snapshot().scene)` once settled, and that it was false
  before. Add a broken fake that acknowledges without applying.
- **TSV-02, fix.** A rejected transaction leaves `snapshot().seq` unchanged, and no `subscribe`
  listener receives a change with `source: "local"` that is not followed by a change restoring
  the scene. Keep the assertion simple: seq unchanged, final scene unchanged.
- **TSV-03, declined.** Add matchers only when a case needs one.
