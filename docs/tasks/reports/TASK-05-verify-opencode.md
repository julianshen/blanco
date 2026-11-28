# TASK-05 Verification: `@blanco/session` adapter contract suite

## Verdict

**Pass with fixes.** The suite covers the brief's required cases and the coordinator ruling items 1-3 are implemented. Scoped done-checks pass. However, the suite has meaningful blind spots: a wrong adapter that does not apply `validOps` (but increments seq/returns ok receipts) passes all but the text case, and several semantic failures are only weakly/indirectly constrained. The contract is useful but not yet strong enough to trust as the sole adapter gate.

## Done-check output

### `npx vitest run packages/session/src`

```
 RUN  v5.1.2 /Users/julianshen/prj/blanco

 Test Files  1 passed (1)
      Tests  16 passed (16)
   Start at  23:56:28
   Duration  121ms (transform 59%, tests 20%, import 14%, worker 7%)
```

### `npm run typecheck -w @blanco/session`

```
> @blanco/session@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
```

(exit 0)

### `npx eslint packages/session/src --max-warnings 0`

```
(no output)
```

(exit 0)

### `npx prettier --check packages/session/src`

```
Checking formatting...
All matched files use Prettier code style!
```

## Invariant coverage

| Required case (brief/ruling)                                                                                             | Test in `contract.ts`                                                                                           | Can it fail on wrong impl?                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| arch p8: submit returns at once; `receipt.affected` names changed node; `settled` resolves ok with outcome               | `arch p8: submit returns at once; receipt.affected names the changed node; settled resolves ok with an outcome` | **Partial.** Checks affected includes expected ids and settled ok/applied                                                                                                                                               | partial. Does not assert sync return before settle, does not assert scene actually changed, does not assert `receipt.local`/`epoch`/affected completeness. Probe: no-apply submit passed this case. |
| arch p8: snapshot before submit unchanged afterwards (immutability)                                                      | `arch p8: snapshot taken before submit is unchanged afterwards`                                                 | **Yes, limited.** Detects in-place mutation of snapshot object. Does not detect adapter returning mutable live scene references from later snapshots.                                                                   |
| arch p8: subscribe reports change with `source:"local"` and affected id; cleanup stops notifications; cleanup twice safe | `arch p8: subscribe reports local change with affected id and cleanup stops notifications safely`               | **Yes.** Probes: wrong source caught; cleanup noop caught. Does not assert change snapshot contains new seq/scene.                                                                                                      |
| arch p8: `seq` never decreases; `pendingIds` empty once settled                                                          | `arch p8: seq never decreases and pendingIds is empty once settled`                                             | **Partial.** Checks non-decreasing across one submit and empty after settle. Probe: stuck `pendingIds` caught; my naive seq-decrease probe was inconclusive due probe construction, but case is narrow (single submit). |
| hard rule 9: same ops+same txnId one effect; same txnId different ops settles `ID_REUSE`                                 | `hard rule 9: resubmitting same txnId with same ops has one effect; different ops settle with ID_REUSE`         | **Yes for ruling 1 additions.** Checks retry settled seq/outcome equals first, and scene/seq unchanged after retry. Existing broken fake `ignoreIdempotency` caught by contract.test.                                   |
| ruling 1: retry submitted before first settles uses one settlement seq (dropped-ack)                                     | `hard rule 9: retrying same txnId before first settles uses one settlement seq`                                 | **Yes.** Broken fake `newSeqOnInflightRetry` caught. Checks both receipts settle same seq, snapshot.seq == seq, pendingIds empty.                                                                                       |
| arch p11: rejected txn leaves snapshot as was and settles ok:false with problem                                          | `arch p11: rejected transaction leaves snapshot unchanged and settles ok false with problem`                    | **Partial.** Accepts sync or async rejection. Checks scene unchanged and pendingIds empty. Does not assert seq unchanged or no local change event emitted.                                                              |
| arch p8: close twice safe; submit after close returns ok:false UNAVAILABLE                                               | `arch p8: close twice is safe and submit after close returns ok false with UNAVAILABLE`                         | **Yes.** Broken fake `allowSubmitAfterClose` caught.                                                                                                                                                                    |
| arch p11: presence defined iff capabilities includes presence                                                            | `arch p11: presence is defined if and only if capabilities includes presence`                                   | **Yes.** Broken fake `omitPresencePort` caught. Only checks presence capability; not general capability/port consistency.                                                                                               |
| arch p8: `text(at).replace` over whole field changes `read()` and snapshot text                                          | `arch p8: text(at).replace over the whole field changes read() and snapshot text`                               | **Yes.** Uses harness `textAddress` (ruling 2). Catches no-apply adapter in probe. Depends on harness providing valid text address in node texts.                                                                       |

## Ruling items 1-3

| Item                                                                                                                                                                          | Status    | Evidence                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Hard rule 9 observes effect, not only receipt; retry after settle keeps `snapshot().seq` and scene unchanged; add dropped-ack in-flight retry case with one settlement seq | **Fixed** | `contract.ts` lines 168-214: after retry settles asserts `session.snapshot().seq` unchanged and scene JSON unchanged. Lines 217-241: new in-flight retry case submits same txnId before settle, asserts same seq, snapshot.seq==seq, pendingIds empty.                                                                  |
| 2. Harness names text field via `textAddress(scene): TextAddress`; heuristic removed                                                                                          | **Fixed** | `contract.ts` `ContractHarness.textAddress` declared; text case calls `harness.textAddress(scene)`. No `firstTextAddress` heuristic present. `contract.test.ts` harness implements `textAddress`.                                                                                                                       |
| 3. Broken fake for each of these two cases that suite must catch                                                                                                              | **Fixed** | `contract.test.ts`: `reapplySettledRetry` fault caught by "detects settled retry advancing snapshot().seq..." expecting hard-rule-9 case name; `newSeqOnInflightRetry` fault caught by "detects in-flight retry assigning a second settlement seq..." expecting in-flight case name. Both pass in observed run (16/16). |

## Mutants / wrong-adapter probes

All probes run in `/tmp/session-verify.YZMZ` (copy of packages/session+model, symlinked node_modules, isolated vitest config). I ran `defineAdapterContract` against deliberately wrong in-test fakes and collected failing case names.

| Wrong adapter / mutant                                                                                | Expected to be caught by     | Result                                                                                                |
| ----------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------- |
| `ignoreIdempotency`: same txnId always reapplied/new receipt                                          | hard rule 9 same-txnId case  | **Caught** (existing contract.test)                                                                   |
| `reapplySettledRetry`: retry after settle increments seq, returns old settlement                      | ruling 1 effect check        | **Caught** (existing contract.test)                                                                   |
| `newSeqOnInflightRetry`: in-flight retry gets new seq settlement                                      | ruling 1 dropped-ack case    | **Caught** (existing contract.test)                                                                   |
| `allowSubmitAfterClose`: submit succeeds after close                                                  | close/UNAVAILABLE case       | **Caught** (existing contract.test)                                                                   |
| `omitPresencePort`: presence capability declared but port undefined                                   | presence case                | **Caught** (existing contract.test)                                                                   |
| `mutateSnapshotInPlace`: snapshot returns live mutable scene                                          | snapshot immutability case   | **Caught** (existing contract.test)                                                                   |
| Subscribe never fires                                                                                 | subscribe case               | **Caught** (probe)                                                                                    |
| Subscribe cleanup noop (listeners never removed)                                                      | subscribe cleanup case       | **Caught** (probe)                                                                                    |
| Wrong subscribe source (`remote` instead of `local`)                                                  | subscribe source case        | **Caught** (probe)                                                                                    |
| `pendingIds` never clears                                                                             | seq/pendingIds case          | **Caught** (probe)                                                                                    |
| Submit after close succeeds (probe variant)                                                           | close/UNAVAILABLE case       | **Caught** (probe)                                                                                    |
| **No-op submit**: does not apply ops, but increments seq, returns ok receipt/settled, fires subscribe | submit/seq/idempotency cases | **MISSED by most cases; caught only by text.replace case** (`1 MISSED-SUBMIT`, only text case failed) |

## Defects

### TSV-01 Submit contract does not prove effect for `validOps` (major)

- **Where:** `packages/session/src/contract.ts` first case (`arch p8: submit returns at once...`) and seq case.
- **Reproduction (temp probe):** Fake adapter with `submit` returning `ok` receipt, `settled ok applied`, incrementing seq, emitting local change, but **not applying** `validOps` to scene. `runContractCollectFailures` reported only `arch p8: text(at).replace over the whole field changes read() and snapshot text` failed; submit/seq/idempotency/snapshot cases passed.
- **Why it matters:** A wrong adapter can pass most of the suite while ignoring structural field operations. The suite's strongest effect assertion is only in the text-binding case.
- **Suggested fix:** After settled `validOps`, assert the targeted node/field in `session.snapshot().scene` reflects the expected change (harness may need `applyExpected(scene, ops)` or `validOps` should be constrained to a known observable effect). At minimum, read the affected node from snapshot and compare to pre-submit.

### TSV-02 Rejected transaction case does not assert seq/event invariants (minor)

- **Where:** `contract.ts` rejected-txn case.
- **Reproduction:** A wrong adapter could increment seq or emit a local change on rejection while restoring scene; current case only checks scene JSON and pendingIds empty after settle.
- **Why it matters:** Rejection should not advance authoritative/local seq in surprising ways; consumers may rely on seq monotonicity semantics and no spurious local change.
- **Suggested fix:** Capture seq before submit; assert seq unchanged after rejection settles; optionally assert no new subscribe event count.

### TSV-03 `ContractTest`/matcher surface is minimal and not obviously sufficient (minor)

- **Where:** `contract.ts` `ContractTest.expect` only has `toBe/toEqual`.
- **Reproduction:** Suite cannot express `toContain`, truthiness beyond `toBe(true)`, or deep partial checks except manual JSON. Some assertions encode awkwardly (`includes(...).toBe(true)`).
- **Why it matters:** Limits future case strength and can encourage weak assertions. Not a current failure, but a maintainability/expressiveness risk.
- **Suggested fix:** Add only needed matchers as they become necessary (`toContain`, `toBeTruthy`, `toHaveLength`) or document the deliberate minimal subset.

## Rule violations

- **Write scope:** `packages/session/src/{contract.ts,contract.test.ts,index.ts}` changed; report written to `docs/tasks/reports/TASK-05-verify-opencode.md`. No other dirs touched.
- **Existing declarations:** Did not modify `packages/session/src/contracts.ts` existing declarations, `packages/model/*`, docs, schemas, tools.
- **No new deps:** `packages/session/package.json` unchanged, depends only on `@blanco/model`.
- **No runtime vitest import in package code:** `contract.ts` defines `ContractTest`; `contract.test.ts` imports vitest (test file, allowed).
- **No module-level mutable state / no suppressions / no Konva-Yjs-DOM-Node in package non-test code:** None observed.
- **Hard rule 8:** Suite doc comment explicitly states not testable here; appropriate.

## Not checked

- Real adapter behavior (`@blanco/local`, `@blanco/shared-client`) - this task only defines suite.
- Concurrency/timing races beyond logical in-flight retry case.
- Presence event payload semantics, asset port behavior, resource port behavior.
- Persistence/durability (hard rule 8), server ack semantics.
- Full TypeScript type-soundness of consumer harness implementations beyond compile of this package.
