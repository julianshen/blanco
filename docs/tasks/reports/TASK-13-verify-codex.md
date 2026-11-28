# TASK-13 verification — Codex

## Verdict

**fail** — the scoped gates pass, but adversarial probes reproduce seven defects, including destructive overwrites of newer work. Do not accept personal undo/redo on the strength of the existing eight undo tests.

Reviewed `undo.ts`, `undo.test.ts`, the adapter history integration, and the memory/IndexedDB journal updates against TASK-13, R-19, R-24, and arch p15. The source's governing rule is: “Restore a field only while the target transaction remains its last writer.”

The 17 external probes produced **8 failures and 9 passes**; the two directions of the edge-body/property conflict are one defect. Ten mutations of temporary implementation copies produced **7 killed and 3 surviving mutants** against the implementer's eight undo tests.

## Done-check output

Independently ran in the working checkout:

| Command                                      | Result                                               |
| -------------------------------------------- | ---------------------------------------------------- |
| `npx vitest run packages/local`              | Exit 0; 3 test files, 54 tests passed                |
| `npm run typecheck -w @blanco/local`         | Exit 0; `tsc --noEmit -p tsconfig.json`              |
| `npx eslint packages/local --max-warnings 0` | Exit 0; no diagnostics                               |
| `npx prettier --check packages/local`        | Exit 0; `All matched files use Prettier code style!` |

I copied local source/tests into `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-verify-n8u2vuee`. Its configuration resolves the four Blanco dependencies to the working checkout and runs the copied local implementation. Baseline copied `undo.test.ts`: 8/8 passed. No implementation or tests were edited in the repository.

Reproduce the adversarial run:

```sh
node /Users/julianshen/prj/blanco/node_modules/vitest/vitest.mjs run \
  --root /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-verify-n8u2vuee \
  --config /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-verify-n8u2vuee/vitest.config.mjs \
  src/probes.test.ts
```

Expected current result: exit 1, 8 failed / 9 passed. Full output is also in `/tmp/task13-probes.log`. Mutation driver: `/tmp/task13-mutants.py`; individual baseline/mutation logs are in the temporary copy. Each mutation was restored before the next run. A final byte comparison found no implementation drift between the reviewed local files and their temporary copies.

## Invariant coverage

Test names below refer to `packages/local/src/undo.test.ts` unless marked external. The brief lists eight tests, but its behavioral requirements are broader.

| Invariant                                                           | Existing test / missing coverage                                                                                                       | Can it fail?                                                                                                                                                                   |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Own actor only; newest ordinary, active target                      | `arch p15: skips moved placement (noop) while restoring untouched prop (partial)` switches actors; rejection test checks older targets | Yes, M01 killed. Does not cover all lifecycle combinations.                                                                                                                    |
| Last 200 ordinary records                                           | **None**                                                                                                                               | M09 survives. External `probe 200 window ordinary bound` passes: 201 field writes, 200 undos, then no target.                                                                  |
| Only actual current redo target, cleared by an ordinary transaction | `a new ordinary transaction after an undo clears the redo target`                                                                      | Yes, M05 killed. Multiple undo/redo cycles on one field fail externally.                                                                                                       |
| History target subscriptions, cleanup and rollback                  | First test asserts the listener was called after a write; it does not count all target changes or assert cleanup                       | Limited. External failed-undo rollback probe verifies both optimistic and correction notifications and restored targets.                                                       |
| Props prefixes in both directions                                   | **None**                                                                                                                               | M08 survives. External child-path then parent-write, and parent-path then child-write probes both pass.                                                                        |
| Whole placement and pose eligibility                                | `restores placement (parentId and order) whole, never split`; partial-move test                                                        | Yes, M02/M03 killed. External pose-carrying placement followed by order-only placement also passes, preserving both the newer order and pose.                                  |
| Part text keys                                                      | **None**                                                                                                                               | External same-part conflict plus independent other-part test passes; legal delimiter-bearing IDs collide and fail.                                                             |
| Edge existence/body/property interactions                           | **None**                                                                                                                               | Both external overwrite directions fail.                                                                                                                                       |
| Node existence versus newer field changes; deletion wins            | **None**                                                                                                                               | External undo-creation/newer-edit probe fails; undo of a prior field edit after a newer node deletion correctly remains noop without resurrection.                             |
| Round-trip undo/redo                                                | `exposes history capability and HistoryPort; undo then redo restores exact canonicalJson`                                              | Tests one property transaction, not the initial creation. Creation redo and two-step property redo fail externally.                                                            |
| Partial/noop and skipped reasons                                    | Partial-move test                                                                                                                      | Yes, M02 killed. Covers placement/property independence, not body/property overlap.                                                                                            |
| Eligible subset goes through domain validation                      | `R-19: undo that would overfill a column under a hard WIP limit is noop with the rule's reason`                                        | Yes, M06 killed.                                                                                                                                                               |
| Three-member group, reverse undo/forward redo                       | `undoes and redoes an undoGroup of three transactions as one`                                                                          | Yes, M04 killed. All three operations are on one field with no interleaving. External `G1, H1, G2; undo G; redo G` preserves active H1, but a 150-operation group cannot undo. |
| Journal flags and targets survive reopen                            | `persists undo and redo targets across IndexedDB reopen`                                                                               | M07 killed. M10 survives because there is no second reopen after redo. External second-reopen test passes on the real implementation.                                          |
| Same-ID history retry preserves settlement after reopen             | **None**                                                                                                                               | External noop-retry probe fails: settlement changes to applied.                                                                                                                |
| Non-target and mixed history rejection                              | `rejects non-target history ops with RULE_VIOLATION and mixed history ops with VALIDATION`                                             | Directly asserts errors for both operations and mixed input.                                                                                                                   |
| History capability and existing adapter contract suite              | First undo test, existing local tests and adapter contract checks                                                                      | All 54 package tests pass. This does not establish history conflict correctness.                                                                                               |

## Mutants

All mutations ran only against copied `src/undo.test.ts`, not the extra probes. The unmodified copy passed all eight tests first. These are executed mutations, not predictions.

| ID  | Temporary change                                                               | Result / detecting test                                                       |
| --- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| M01 | Remove actor filtering from `findUndoTarget`                                   | **Killed**, 3 failures: cross-actor partial, WIP-limit, whole-placement tests |
| M02 | Exact write keys never conflict                                                | **Killed**, 2 failures: partial-move and whole-placement tests                |
| M03 | Include parent/order values in placement key, splitting ownership by value     | **Killed**, 2 failures: partial-move and whole-placement tests                |
| M04 | Ignore `undoGroup` and use only target record                                  | **Killed**, three-transaction group test                                      |
| M05 | Continue past ordinary records when finding redo instead of clearing the stack | **Killed**, ordinary-write-clears-redo test                                   |
| M06 | Label a rejected history pipeline `applied` instead of `noop`                  | **Killed**, WIP-limit test                                                    |
| M07 | Disable IndexedDB `markUndone` updates                                         | **Killed**, reopen test                                                       |
| M08 | Replace bidirectional props-prefix matching with exact path matching           | **Survived**, 8/8 passed                                                      |
| M09 | Change window from 200 to 201                                                  | **Survived**, 8/8 passed                                                      |
| M10 | Disable IndexedDB `clearUndone` updates                                        | **Survived**, 8/8 passed                                                      |

The surviving mutants identify missing regression assertions; they do not mean those three branches currently fail. External probes verified current prefix behavior, the ordinary-record boundary, and the second reopen after redo.

## Defects

### RV13-01 — P1: edge-body and property writes do not conflict; undo overwrites newer values

**Location:** `undo.ts:25–34`, `undo.ts:56–82`, `undo.ts:167–178`.

**Requirement:** TASK-13 behavior 2–3; arch p15 last-writer eligibility. An `edge.put` replaces the edge's props, so its write footprint overlaps property paths.

**Minimal reproduction:** use an existing `test.edge` with point endpoints and `props.label = "old"`. Close/reopen the same memory backend to switch actors, awaiting every settlement.

1. Alice updates the edge through `edge.put`, setting label to `"alice"`.
2. Bob writes `field.set(target="edge", id="e", path=["label"], value="bob")`.
3. Alice undoes her edge update.

**Observed:** label becomes `"old"`, overwriting Bob. Expected: retain `"bob"` and skip the conflicting inverse. Reversing the operation types also fails: Alice's field update, Bob's whole-edge update, Alice undo → `"old"` again.

**Cause:** `edge.put` produces exact `exists/body` keys; edge properties produce `kind: "props"`. Cross-kind comparisons always return false.

**Suggested fix:** represent replacement-body/property overlaps explicitly and symmetrically. Guard all state the inverse actually replaces, rather than only its operation name. Cover both directions and edge deletion versus newer fields/text.

### RV13-02 — P1: undoing creation deletes another actor's later work

**Location:** `undo.ts:39–42`, `undo.ts:167–178`.

**Requirement:** arch p15 protects newer changes; TASK-13 behavior 3 checks inverse write footprints.

**Reproduction:** Alice adds node `a`; Bob subsequently writes `a.props.x = 2`; Alice reopens and undoes her add.

**Observed:** node `a` disappears, including Bob's property. The node-removal inverse is considered eligible because its sole key is `node:a:exists`. Bob's property key never conflicts.

**Expected:** a destructive inverse must not erase fields now owned by a later transaction. Skip removal and report the conflict.

**Suggested fix:** distinguish existence creation from destructive removal footprints. A removal guard must consider newer writes to the object state it destroys, including text and structural state, and relevant dependent state. Keep field-level independence for non-destructive inverses.

### RV13-03 — P1: ordinary two-step undo/redo loses the second redo

**Location:** `undo.ts:135–150`, `undo.ts:235–246`.

**Requirement:** TASK-13 behavior 1 and 5; redo reapplies the undo inverse with correct eligibility.

**Reproduction:** one actor, existing node:

```text
T1: props.x = 1
T2: props.x = 2
undo T2
undo T1
redo T1
redo T2
```

**Observed:** final `x = 1`; last redo settles `noop`, skipped `props.x`, reason `changed since`. Expected: `x = 2`. No other actor or intervening ordinary edit exists.

**Cause:** the undo/redo sequence for older T1 is treated as a blocking later writer relative to the undo of T2, even after it has restored the predecessor state. The `localSeq`/`undoneBy` heuristic does not model effective writer provenance through cancellation/reapplication.

**Suggested fix:** track or reconstruct effective field ownership through history operations, including completed redo pairs. Add multi-level same-field undo/redo, multiple groups and reopen variants; do not merely ignore all history records, since genuinely newer history effects can conflict.

### RV13-04 — P1: redo of a node creation is blocked by its own undo tombstone

**Location:** `adapter.ts:136–145`, `adapter.ts:415–416`, `adapter.ts` update of `removed` after applying history.

**Requirement:** the TASK-13 round-trip and redo behavior, alongside R-24 deletion protection.

**Reproduction:** add node `a`; undo that add; immediately redo it, with no intervening transaction.

**Observed:** redo settles `noop`, skipped `exists`, reason **`Id a is tombstoned`**. The node remains absent. The existing canonical round-trip test only undoes a subsequent property write, so it misses this basic case.

**Suggested fix / required policy:** distinguish explicit history restoration of the removal produced by this undo from stale resurrection after an independent deletion. Permit only a coordinator-approved, eligibility-checked history restoration path, persisted across reopen. Do not disable ordinary tombstone checks globally. If the intended policy forbids even this explicit redo, revise the advertised round-trip contract and history availability; the current UI exposes a redo target that cannot work.

The adversarial newer-deletion test passed: Alice edits, Bob deletes, Alice undoes her edit → noop, node remains deleted. Preserve that protection.

### RV13-05 — P2: legal part-text addresses collide in last-writer keys

**Location:** `undo.ts:69–75`.

**Requirement:** TASK-13 behavior 2: one key per actual text field; R-24 portable part keys.

**Reproduction:** initialize nodes `a:b` and `a`.

1. Alice writes `{nodeId:"a:b", partId:"p", field:"title"}` from empty to `"alice"`.
2. Bob writes `{nodeId:"a", partId:"b:p", field:"title"}` from empty to `"bob"`.
3. Alice undoes her transaction.

Both operations pass the real pipeline. Both history keys become **`text:node:a:b:p/title`**.

**Observed:** Alice gets `noop` instead of undoing her independent field. Ordinary same-part conflicts and distinct ordinary part names behaved correctly in a separate probe.

**Suggested fix:** compare structured owner kind/ID/part/field tuples, or use an unambiguous tuple encoding such as JSON. Do not add an undocumented colon restriction to IDs.

### RV13-06 — P1: accepted oversized undo groups become permanent noops

**Location:** `undo.ts:198–224`, `adapter.ts:407–423` and journal flag updates.

**Requirement:** TASK-13 behavior 1 promises the whole undo group; TASK-11 uses groups for operations split at the transaction limit. This is also a contract-integration conflict with TASK-13's “one transaction” wording and the default 100-operation pipeline limit.

**Reproduction:** existing node `a`; commit three transactions in group `g`, each setting 50 distinct props (`p0` through `p149`). Every original transaction is below the limit. Undo the newest group member.

**Observed:** all 150 inverses are passed to one default-limited pipeline. Settlement is `noop`, with **`Too many submitted operations`**. All properties remain. Nevertheless, every group member is marked undone; `undoTarget` advances past the group and redo points to a noop undo record with no restorative inverse.

**Suggested fix:** settle an explicit bounded grouped-history policy: either an approved atomic internal history limit covering accepted groups, or a coordinated grouped execution protocol with correct failure/undo bookkeeping. If a group cannot be undone, detect/report that policy before accepting it as a grouped undoable action. Do not silently consume its history as an ordinary domain-rule noop. Test a real 250-sticky group, not just three single-operation writes.

### RV13-07 — P2: a retried noop/partial undo becomes “applied” after reopen

**Location:** `adapter.ts:190–202`; `JournalRecord` persistence currently has no settlement outcome/skips.

**Requirement:** hard rule 9 / durable retry semantics; arch p15 requires accurate partial/noop results and reasons.

**Reproduction with fake IndexedDB:** seed node `a`; Alice writes `props.x=1`; Bob later writes `props.x=2`. Alice submits `history.undo` for her write using transaction ID `retry-undo`. It correctly settles at sequence 4 with:

```json
{
  "seq": 4,
  "epoch": 0,
  "outcome": "noop",
  "skipped": [{ "id": "a", "field": "props.x", "reason": "changed since" }]
}
```

Close/reopen Alice's session and resubmit the identical operation with the same transaction ID.

**Observed:** no duplicate scene effect, but the reconstructed receipt says:

```json
{ "seq": 4, "epoch": 0, "outcome": "applied", "skipped": [] }
```

**Suggested fix:** persist the original settlement outcome and skipped reasons atomically with the history journal/receipt, then reconstruct the same response on retry. This needs a coordinator-owned storage declaration change, or an approved equivalent persistent receipt record. Recomputing eligibility against a later journal is insufficient to reproduce the original explanation.

## Rule violations

- I wrote only this report in the repository. Probes, mutant implementations, configuration and logs are external temporary files. The temporary `node_modules` link is outside the repository; no repository symlink was created.
- The visible TASK-13 implementation diff is within local source. `git diff` showed no changes to protected `packages/local/src/store.ts` or the local package dependency manifest. Coordinator additions to declarations are not attributed to the implementer. Shared-worktree history cannot prove who wrote every unrelated file.
- No new TASK-13 dependency, module-level mutable client state, array-position identity, or new forbidden runtime import was found. Journal array indices are used for traversal; transaction identity remains `txnId`. IndexedDB remains in its designated backend.
- The pre-existing untracked `packages/local/local` link was visible before verification and was left untouched.
- The implementer report has no explicit Guesses section. Its only explicit code-level draft policy here, `MAX_UNDO_WINDOW = 200`, agrees with the task brief. The brief also authorizes grouping and the new history declarations. However, treating every history record via the current `isBlockingLaterRecord` heuristic is not a source-sanctioned replacement for effective last-writer tracking (RV13-03).
- `docs/specs/contracts.md` still says the last-writer test on a local board “always passes” because of the lease. That digest is insufficient for sequential actors across reopen and is superseded here by TASK-13's explicit eligibility requirement and arch p15. The implementation already attempts the stronger rule; defects above are judged against it.

## Not checked

- Real-browser IndexedDB crash/power-loss atomicity. Reopen tests used `fake-indexeddb`; history write grouping was also inspected in both backends.
- Yjs origin-based collaborative text undo, IME, shared-server epochs or history compaction; this task implements local structural/conditional text history.
- Exhaustive property-based sequences, every plugin's domain/private-state behavior, or deep cyclic invalid scenes. The probes use valid operations accepted by the shared pipeline.
- The boundary policy when a recent group's oldest member lies outside the last 200 ordinary records is not explicitly resolved by the brief: “whole group” and the window can conflict. The ordinary 200-record boundary was tested; I did not count that ambiguity as another defect.
- No fix was applied. In particular, the passing deletion-resurrection, props-prefix, placement, ordinary-window, interleaved-group, rollback-notification and second-reopen probes should be retained while fixing the failures.

## Re-verification

### Verdict

**fail — the original reproductions are fixed, but the expanded rulings are not fully satisfied.** Four additional defects remain, including overwriting another actor's undo and a live/durable divergence on retry of an internal grouped transaction.

I read the coordinator ruling and implementer's Fixes section, inspected the revised implementation, reran the original probes against a fresh copy, and added ten new adversarial cases. The implementation copy matched the working source after verification. No source or repository test was changed.

### Scoped checks and reproducibility

All scoped gates independently pass:

- `npx vitest run packages/local`: 3 files, **61 tests passed**.
- `npm run typecheck -w @blanco/local`: exit 0.
- `npx eslint packages/local --max-warnings 0`: exit 0, no diagnostics.
- `npx prettier --check packages/local`: exit 0, all matched files use Prettier style.

Fresh temporary copy: `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify-ph7_8c6l`.

The unmodified original external suite passed 16/17. Its remaining failure was an API expectation changed by the ruling: after a grouped undo, the redo target is now the last member individually undone, rather than the original newest member. I changed **only that probe's redo request** to use `session.history.redoTarget()` in `adjusted-original-probes.test.ts`; all **17/17** then passed. The untouched version remains as `original-probes.test.ts` for comparison.

The ten new probes in `new-probes.test.ts` yielded **5 failures / 5 passes**, consolidated into four findings below. Combined adjusted-original and new result: **5 failed / 22 passed**.

```sh
node /Users/julianshen/prj/blanco/node_modules/vitest/vitest.mjs run \
  --root /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify-ph7_8c6l \
  --config /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify-ph7_8c6l/vitest.config.mjs \
  src/adjusted-original-probes.test.ts src/new-probes.test.ts
```

Current expected exit: 1. Output: `/tmp/task13-reverify.log`. Mutation driver: `/tmp/task13-reverify-mutants.py`; mutation logs are in the fresh temporary copy.

### Ruling-by-ruling disposition

| Ruling                                                                                  | Independent result                                                                                                                                                                                                                                                                       | Disposition                                                                                                                                                                        |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RV13-01: symmetric edge-body conflicts and props prefixes                               | Both original edge overwrite directions now skip correctly. Both original props-prefix directions still pass.                                                                                                                                                                            | **Original defect fixed.**                                                                                                                                                         |
| RV13-02: creation guard covers node, descendants, new/moved-in children and bound edges | Original newer-property test passes. New separate tests for later child addition, moved-in child and bound edge pass with `changed since`. Descendants created in the original transaction are missed, preventing an unrelated eligible inverse from applying.                           | **Incomplete**, RV13-09 below. The implementer's test title mentions child/edge cases, but its body only tests a property edit; the extra cases here were independently exercised. |
| RV13-03: undo/redo stack                                                                | Original two-level same-actor round-trip now passes; ordinary-write clearing and interleaved-group probe also pass. The fix ignores all history records, including another actor's newer undo.                                                                                           | **Incomplete**, RV13-08 below.                                                                                                                                                     |
| RV13-04: exempt exactly the undo's own removed IDs on redo                              | Original creation→undo→redo succeeds. Original newer-independent-deletion probe still prevents resurrection. Reviewed exemption construction from that member's undo record.                                                                                                             | **Original defect fixed** for tested cases.                                                                                                                                        |
| RV13-05: structured text identity with model `textKey`                                  | Original colon-bearing owner/part collision test passes. Same-part conflict and different-part independence remain correct.                                                                                                                                                              | **Fixed.**                                                                                                                                                                         |
| RV13-06: one transaction per group member, ordered and newly grouped; inverse limit 200 | Original 150-operation group undo passes; implementer round-trip passes. New backend inspection confirms member count, newest-first undo, oldest-first redo, dependency chaining and fresh common undo group. New 100-locked-node case produces a 200-operation inverse and round-trips. | **Operation sizing/order fixed; transaction identity incomplete**, RV13-10 below.                                                                                                  |
| RV13-07: persist and replay settlement                                                  | Original same-ID noop retry after IndexedDB reopen now reproduces outcome/skips exactly. New grouped-redo retry also preserves settlement, but loses part of its public affected-ID list.                                                                                                | **Original settlement defect fixed; related receipt regression**, RV13-11 below.                                                                                                   |

### Mutation checks on the fixed implementation

Each mutation ran against the revised 15-test `undo.test.ts` in the fresh temporary copy and was restored afterward. **7 killed, 1 survived.**

| ID    | Mutation                                                     | Observed result                                  |
| ----- | ------------------------------------------------------------ | ------------------------------------------------ |
| R-M01 | Disable one direction of edge-body conflict                  | **Killed** by RV13-01 regression                 |
| R-M02 | Accept node-removal inverses without checking later writes   | **Killed** by RV13-02 regression                 |
| R-M03 | Include history records indiscriminately among blockers      | **Killed** by three-member group round-trip      |
| R-M04 | Remove own-undo tombstone exemption                          | **Killed** by RV13-04 regression                 |
| R-M05 | Recombine owner ID and text key into ambiguous colon strings | **Killed** by RV13-05 regression                 |
| R-M06 | Plan only the newest undo-group member                       | **Killed** by original and oversized group tests |
| R-M07 | Reconstruct retry outcomes as `applied` unconditionally      | **Killed** by RV13-07 regression                 |
| R-M08 | Lower history inverse `maxOps` from 200 to 100               | **Survived**, all 15 tests pass                  |

R-M08 shows that the implementer's 150-operation group regression does not test a member whose inverse exceeds 100: each member has only 50 inverse operations. The new external 100-locked-node test exercises the actual 200-operation branch and passes on the unmodified fixed implementation.

### Remaining and new defects

#### RV13-08 — P1: redo overwrites another actor's newer undo

**Location:** `undo.ts:189–190`, `filterEligibleOps`.

The original RV13-03 warned against ignoring all history records. The fix now requires `later.reverses === undefined`, so **every** undo/redo record is excluded from the blocking set.

**Reproduction:** seed node `a` without `props.x`, then close/reopen the same backend between actors:

```text
Bob:   B = set x=1
Alice: A = set x=2
Alice: undo A        -> x=1
Bob:   undo B        -> x absent
Alice: redo A
```

**Observed:** Alice's final redo settles `applied` and writes `x=2`, replacing Bob's newer undo. Expected: preserve Bob's newer field effect and return noop/skipped. At the redo precondition point, Alice's undo is no longer the field's last writer.

**Fix:** distinguish a same-stack cancellation/reapplication from an independent later history effect. Track effective ownership/provenance, or replay history sufficiently to recover it. Keep the now-passing two-level same-actor redo test while adding this cross-actor case; neither “all history blocks” nor “no history blocks” satisfies arch p15.

#### RV13-09 — P2: creation protection misses descendants from the target transaction

**Location:** `undo.ts:193–218`, `undo.ts:237`.

`collectProtectedDescendants` reconstructs ancestry only from **later blocking records**. It cannot discover a child already added in the transaction being undone.

**Reproduction:** Alice's one transaction adds parent `p`, child `c` under `p`, and unrelated root `unrelated`. Bob later sets `c.props.x=2`. Alice undoes her transaction.

**Expected:** skip removal of `c` and its protected parent `p`; remove `unrelated`; settle `partial`.

**Observed:** the child inverse is skipped, but the parent inverse is incorrectly considered eligible. Running it while `c` remains fails structural validation, so the entire eligible subset becomes `noop`; `unrelated` also remains.

**Fix:** seed the protected-descendant set from the relevant existing/original hierarchy, including nodes created together in the target, before incorporating later child/edge references. This is not a request to bypass the pipeline's all-or-nothing validation; the parent inverse should have been excluded during eligibility. Add the mixed protected-subtree/unrelated-root regression.

#### RV13-10 — P1: generated group transaction IDs collide and bypass live deduplication

**Location:** `adapter.ts:422`, journal construction around `adapter.ts:547`, `adapter.ts:613`.

There are two reproduced failures in the internal member-ID lifecycle:

1. **Collision:** first commit an ordinary transaction with host-supplied ID `undo-request#1`. Then commit a two-member undo group and submit its undo with the distinct host ID `undo-request`. The generated first member reuses `undo-request#1`; settlement fails with `ID_REUSE`, request ID `undo-request#1`, message `Transaction id reused`. The public ID was new; it was the adapter's unchecked derived ID that collided.
2. **Live retry applies an effect twice:** undo a two-member group with public ID `undo-request`, producing internal `undo-request#1` whose normalized operation is `field.unset a.props.y`. Commit a later ordinary `y=99`. Resubmit that internal member's identical operation under `undo-request#1`. The live `seen` map contains only the public group ID, so it speculatively unsets `y` again. The backend recognizes the duplicate and returns success without writing it again. Observed after settlement: **live scene `{}` versus durable scene `{y:99}`**.

This is a hard rule 9 violation, not merely an inconvenient identifier format. It can also leave the live sequence ahead of durable storage.

**Fix:** allocate/check every internal ID against committed and pending IDs before staging; register every member's payload digest and receipt in the live deduplication map, with correct durable settlement and retry behavior. Use the same identity rules on load and during a live session. Test both pre-existing suffix IDs and same-payload retries after a later ordinary edit.

#### RV13-11 — P2: grouped receipt loses affected IDs after reopen

**Location:** `adapter.ts:197`, compared with aggregate `Receipt.affected` construction in `submit`.

**Reproduction with fake IndexedDB:** group two transactions, one setting a prop on node `a`, one on node `b`. Undo the group, then redo it with public transaction ID `redo-request`. Save its receipt; close/reopen and retry the identical redo with `redo-request`.

**Observed:** settlement outcome/skips/sequence are identical, but `affected` changes from **`["a","b"]` to `["b"]`**. The loaded receipt derives IDs only from the public last member's `record.ops`, while the original receipt represented the whole group.

**Fix:** persist the public aggregate receipt data or reconstruct its complete, explicitly identified member set on reopen. Preserve member receipts as member-only and the public receipt as aggregate; do not infer arbitrary same-group ordinary records. Add a multi-node grouped retry assertion for the entire receipt, not just settlement.

### Scope and remaining limits

- Protected `store.ts` settlement changes were coordinator-owned as stated in the ruling. This re-verification edited no declarations, source, tests, manifests or dependencies.
- All new tests and mutations were external; only this report was appended. No repository symlink was created.
- The original protection against newer deletion, props-prefix handling, whole placement, ordinary 200-record window, rollback notifications and reopen target tests continue to pass.
- The new real-group backend inspection and 200-operation inverse tests pass. The five failed assertions are the four findings above; they do not invalidate those specific successful checks.
- Real-browser crash/power-loss behavior, exhaustive group-failure recovery and every possible plugin-private history effect remain unverified. No fixes were applied.

## Re-verification 2

### Verdict

**fail** — all four original RV13-08..RV13-11 reproductions pass after Fixes 2, but seven additional adversarial cases produce six failures, consolidated into four defects below. One still overwrites another actor's newer history effect. The second undo cycle also fails without any intervening writer.

Reviewed the second coordinator ruling and Fixes 2 against TASK-13, R-19 and arch p15. Ruling 2 says: “undo and redo records are writes like any other: their keys count in later eligibility checks”. R-19 requires restoration only while the target remains the field's last writer.

### Done-check output

Independently ran these before the concurrent ownership/Web Locks work began changing the backends:

| Command                                      | Result                                       |
| -------------------------------------------- | -------------------------------------------- |
| `npx vitest run packages/local`              | Exit 0; 3 files, **65 tests passed**         |
| `npm run typecheck -w @blanco/local`         | Exit 0; no diagnostics                       |
| `npx eslint packages/local --max-warnings 0` | Exit 0; no diagnostics                       |
| `npx prettier --check packages/local`        | Exit 0; all matched files use Prettier style |

Fresh isolated source copy: `/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify2-zdhvrvh4`. All probes and mutants were written there or under `/tmp`; no repository implementation/test file was changed and no repository symlink was created.

The previous 27 external probes now all pass. In the previous live-derived-ID retry probe, changed only the requested internal ID from `undo-request#1` to `undo-request/0`, as explicitly required by ruling 2. The old `#1` host-ID collision probe remains unchanged and passes. The implementer's new slash-ID collision regression also passes.

Combined copied `undo.test.ts` plus previous probes plus seven new probes: **47 passed / 6 failed (53 total)**. The 19 implementation tests pass; the six failures are new probes.

```sh
node /Users/julianshen/prj/blanco/node_modules/vitest/vitest.mjs run \
  --root /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify2-zdhvrvh4 \
  --config /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify2-zdhvrvh4/vitest.config.mjs \
  src/undo.test.ts src/adjusted-original-probes.test.ts \
  src/new-probes.test.ts src/adversarial2.test.ts
```

Expected exit 1. Output: `/tmp/task13-reverify2.log`. Mutant driver: `/tmp/task13-reverify2-mutants.py`; per-mutant logs are in the temporary directory. Mutations were restored after each run. Final comparison confirmed `adapter.ts` and `undo.ts` still match the reviewed copies. Concurrent ownership work subsequently added `ownership.ts`/its test and changed backend files/index; the gate results above describe the captured Fixes 2 state, not that later work.

### Invariant coverage

The earlier full coverage tables remain applicable; all 27 prior probes were rerun. This table records current evidence and remaining gaps, rather than treating the four added tests as comprehensive.

| Invariant                                                               | Covering test/probe                                                                                                                             | Can it fail / result                                                                                                                |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| RV13-08: another actor's undo remains a later write                     | Implementer `RV13-08: redo cannot overwrite another actor's newer undo`; original external reproduction                                         | Pass; M1 kills the removed-history-blocker mutant. Another actor's **redo** remains broken, RV13-13.                                |
| RV13-09: descendants created by the target protect the parent           | Implementer `RV13-09: creation protection covers descendants created in the same target transaction`; original external mixed-subtree/root case | Pass; M2 killed. Repeating after redo fails due to RV13-12.                                                                         |
| RV13-10: slash member IDs, collision rejection, live dedup              | Implementer `RV13-10: grouped undo/redo derives <txnId>/<index> ids and deduplicates both public and derived ids`; updated external live retry  | Pass; M3 and M5 killed. New `derived id retries survive reopen without replay` also passes, including different-payload `ID_REUSE`. |
| RV13-11: successful grouped receipt preserves affected IDs              | Implementer `RV13-11: retried grouped receipt after IndexedDB reopen preserves full affected ids`; original fake-IndexedDB reproduction         | Pass; M4 killed. Host group aliasing and incomplete groups still corrupt reconstruction, RV13-14/15.                                |
| Own actor, current target and mixed-op rejection                        | Existing partial-move/actor tests and `rejects non-target history ops with RULE_VIOLATION and mixed history ops with VALIDATION`                | Pass; direct error and ownership assertions.                                                                                        |
| Last 200 ordinary records                                               | Previous external `probe 200 window ordinary bound`                                                                                             | Pass. No new implementation regression added for this bound.                                                                        |
| Target notifications and rollback                                       | Existing history listener test; previous external failed-undo rollback probe                                                                    | Pass, including optimistic/correction target changes. Not an exhaustive subscription lifecycle test.                                |
| Props prefixes, whole placement/pose, part text, edge bodies            | Existing RV13-01/RV13-05 and placement tests; prior external prefix/part/pose probes                                                            | Pass, including both prefix directions and independent part keys.                                                                   |
| Newer deletion and own-undo tombstone exemption                         | Existing RV13-04; prior external deletion/creation probes                                                                                       | Pass for one cycle. The second cycle is broken, RV13-12.                                                                            |
| Domain validation and skipped reasons                                   | Existing R-19 WIP-limit test; prior external partial/noop checks                                                                                | Pass.                                                                                                                               |
| Group order, per-member writes, common fresh group and dependency chain | Existing three-member/oversized tests; previous external backend inspection                                                                     | Pass. Partial persistence/retry is uncovered by those tests, RV13-15.                                                               |
| One member may have a 200-operation inverse                             | Previous external `new: one inverse can contain 200 operations`                                                                                 | Pass on real implementation; implementation suite still misses this boundary (M6 survives).                                         |
| Redo stack, clearing by ordinary commit, repeated cycles                | Existing RV13-03 and ordinary-write-clears-redo tests                                                                                           | First cycle passes. New single-target and two-target repeated-cycle probes fail, RV13-12.                                           |
| Reopen and settlement replay                                            | Existing reopen/RV13-07/RV13-11; prior external fake-IndexedDB retries                                                                          | Pass for their successful/complete histories. New failed-group and alias cases fail.                                                |
| History capability and adapter contract                                 | Existing contract tests and capability assertions                                                                                               | Pass in the 65-test package run.                                                                                                    |

### Mutants

Executed against only the copied **19-test implementation `undo.test.ts`**, not the external probes. Five killed, one survived.

| Mutant           | Change                                                          | Result                   |
| ---------------- | --------------------------------------------------------------- | ------------------------ |
| M1-history       | Ignore history records in the blocker set again                 | **Killed**, RV13-08      |
| M2-descendants   | Use `localSeq > afterSeq` instead of `>=` for hierarchy records | **Killed**, RV13-09      |
| M3-member-cache  | Remove registration of derived member receipts in live `seen`   | **Killed**, RV13-10      |
| M4-affected      | Rebuild aggregate affected IDs from only the last member        | **Killed**, RV13-11      |
| M5-collision     | Disable the pre-staging derived-ID collision check              | **Killed**, RV13-10      |
| M6-inverse-limit | Reduce history inverse maxOps from 200 to 100                   | **Survived**, 19/19 pass |

### Defects

#### RV13-12 — P1: a transaction cannot be undone again after redo

**Location:** `undo.ts:189–215`, especially the strict `target.localSeq < afterSeq` redo exception, and the history scan in `filterEligibleOps`.

**Minimal reproduction:** seed node `a`; commit T = `field.set a.props.x=1`; undo T; redo T; undo T again, using the current target each time. No other actor, reopen or intervening write is needed.

**Expected:** the last undo is `applied` and removes `x`.

**Observed:** `noop`, skipped `a/props.x` with `changed since`; `x` remains 1. The redo of T is treated as an independent blocker of T because the original target sequence equals `afterSeq`. The caller receives T as the valid undo target but cannot reverse it.

A two-target stack also passes its first complete cycle and then fails the second undo of the newest target: `x` remains 2 instead of returning to 1. A creation→undo→redo→other-actor-child-edit→undo variant returns whole `noop` instead of preserving the protected subtree and deleting the unrelated root. These three failed probes share the repeated-cycle eligibility problem.

**Suggested fix:** model the effective current incarnation/provenance of the target after redo, rather than comparing every history record to its original sequence. Pair the correct undo/redo cycle; `latestUndoSeqByTarget` currently stores the first history record it encounters. Add single-target repeat, repeated two-level stack and creation repeat tests, while retaining independent-actor blocker tests.

#### RV13-13 — P1: redo overwrites another actor's newer redo

**Location:** `undo.ts:211–214`, the purported same-stack redo exclusion.

**Reproduction** (close/reopen between actors on the same memory backend; initially no `x`):

```text
Bob:   B = set a.x=1
Alice: A = set a.x=2
Alice: undo A       -> x=1
Bob:   undo B       -> x absent
Bob:   redo B       -> x=1
Alice: redo A
```

**Expected:** Alice's last redo preserves Bob's newer reapplication, returning `noop`/`changed since`.

**Observed:** `applied`, no skipped fields, `x=2`. The original RV13-08 case without Bob's redo is fixed; adding that redo defeats the fix. The exception checks sequence relationships but no actual same-stack provenance or actor identity, so Bob's redo is excluded as though it belonged to Alice's stack.

**Suggested fix:** count independent undo **and redo** effects as later writers, as ruling 2 requires. Exempt only proven cancellation/reapplication within the target's own history chain. Do not repair RV13-12 by broadly ignoring redo records; this case must remain protected.

#### RV13-14 — P2: host undo-group names contaminate reconstructed public receipts

**Location:** `adapter.ts:212–245`, `historyGroups` collection and aggregate receipt reconstruction.

**Reproduction:** seed nodes `a` and `b`; group two writes on `a` under `g`; undo them with public transaction ID `request`. Its receipt is `affected=["a"]`, settlement sequence 5. Commit an ordinary write `b.x=99` with the legal host-supplied `undoGroup="hundo:request"`. Close/reopen, then retry the identical public undo under `request`.

**Observed:** the cached retry changes to `affected=["a","b"]` and sequence **6**, borrowing the unrelated ordinary transaction. Expected: the original `["a"]` and sequence 5. No public contract reserves this undoGroup prefix. Collection accepts every prefix-matching record and checks only that the first has `reverses`.

This directly reopens the RV13-11 requirement: member receipts must remain member-only and the public receipt must describe its explicitly identified members, not arbitrary same-group records.

**Suggested fix:** identify internal members using validated derived IDs, history kind/target and an explicit request association. Do not interpret an unrestricted host undoGroup string as trusted receipt metadata. If the journal cannot represent that association safely, report the declaration gap to the coordinator.

#### RV13-15 — P1: an incompletely persisted group reopens as a successful complete request

**Location:** `adapter.ts:221–245` and grouped staging/settlement persistence around `adapter.ts:445–665`.

**Reproduction:** seed `a`; group G1 sets `x=1`, G2 sets `y=2`. Submit undo G2 with public ID `u`. A backend wrapper lets `u/0` commit, then returns `UNAVAILABLE` for `u/1`. Await the public receipt, close, remove the injected failure, reopen the same backend and retry the exact public operation with ID `u`.

**Observed:** the original receipt fails with `UNAVAILABLE` / request `u/1`. Durable state correctly contains only the completed first inverse (`x=1`, `y` absent). After reopen, the retry immediately resolves **`applied`, skipped=[]**, sequence 4, while `x=1` remains untouched. Only `u/0` exists, but the reconstruction loop treats the last _available_ member as the final member of the submitted request.

**Expected:** never report the whole two-member request as successfully applied when one inverse was never committed. Preserve an honest incomplete/failed result, or resume the remaining member under defined retry semantics; successful completion must reverse both eligible members. The probe permits either a non-success result or genuinely completed state.

**Suggested fix:** persist enough request membership/completion metadata to distinguish a complete group from a committed prefix. Reconstruct a successful public receipt only after validating completion, and specify retry recovery for a partial prefix. A group name plus the last record found cannot establish completion. If existing journal fields cannot carry this, raise the contract issue rather than synthesizing success.

### Rule violations

- No unrelated implementation changes were made by this verification. Only this report was appended; all executable probes/mutants are external.
- The reviewed TASK-13 diff changes local implementation/tests and the already-authorized backend plumbing; no new dependency or protected declaration change was found in the captured Fixes 2 changes. No module-level mutable adapter/history state or prohibited rendering/CRDT API was introduced by these fixes.
- Derived member index is used as the coordinator-prescribed transaction-ID suffix, not as object identity.
- The implementer's new `hundo:`/`hredo:` encoding is a proposed storage convention, not a reserved public namespace or proof of group completion. Its insufficient validation is covered by RV13-14/15.

### Not checked

- Concurrent ownership/Web Locks changes are outside this re-verification and were not folded into the captured backend snapshot.
- Browser crash/power-loss testing, every possible partial-group failure position and exhaustive plugin-private history interactions remain unverified. The new failure probe injects a backend rejection after a durable first member; prior receipt-reopen probes use fake IndexedDB.
- Five mutants are killed, but the surviving inverse-limit mutant and six new failing assertions show that the 19 implementation history tests still do not establish the full contract. No fixes were applied.

## Probe handoff for ruling 3: linear local history

This checklist supersedes the earlier probes' selective-undo expectations for the local rewrite. It is a test-porting inventory, **not a verification of the redesign implementation**. No implementation or permanent test was changed here.

All source fixtures are available in the external directory:

`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-reverify2-zdhvrvh4/src/`

Below, **O** means `adjusted-original-probes.test.ts`, **N** means `new-probes.test.ts`, and **A** means `adversarial2.test.ts`; numbers are starting lines. The list accounts for all **34 external test cases** across these files (including parameterized cases). Port fixtures and assertions deliberately: old tests expecting local `partial`, selective last-writer filtering, or derived member transactions must not be copied unchanged.

### Keep as permanent regressions

- [ ] **Single-target repeated cycle** — A:145, `single target undo redo undo needs no reopen or intervening edit` (RV13-12). Seed a node; set x=1; undo, redo, undo again. Every successful history step is `applied`; final x is absent. Extend to several cycles.
- [ ] **Two-level stack order** — O:162, `probe two undos then two redos on same property`. Commit x=1 then x=2; undo newest then oldest; redo oldest then newest. Compare the entire canonical scene at all four boundaries, not just the final x.
- [ ] **Repeated stack cycles with reopen** — A:105, `cycle: two-field stack roundtrips three times`. Despite its title, this fixture writes one property twice. Repeat the preceding round-trip three times, closing/reopening between cycles; targets and scenes must remain correct.
- [ ] **Creation and own tombstones** — O:167, `probe redo own creation after undo` (RV13-04). Add a node, undo its creation, redo it; the same ID and full canonical node return. Retain the own-undo tombstone exception, not a blanket resurrection exemption.
- [ ] **Second reopen after redo** — O:182, `probe cleared undone marker survives second IndexedDB reopen`. Undo a property transaction, reopen fake IndexedDB, redo, reopen again. Original transaction is the undo target, redo target is null, and the restored value remains durable.
- [ ] **Large grouped inverse** — O:144, `probe oversized group actually undoes`. Three ordinary members with 50 independent property writes each share one group. Undo all 150 operations and redo them. Under ruling 3 this must be **one pipeline call and one backend write per history request**, with an adequate local maxOps allowance, not three member writes.
- [ ] **One inverse containing 200 operations** — N:128, `new: one inverse can contain 200 operations`. Add 100 locked nodes, then undo and redo. Their inverses need the larger limit; assert full canonical round-trip. This catches the inverse-limit mutant that survived all three implementation suites.
- [ ] **Whole grouped receipt survives reopen** — N:131, `new: grouped redo returns aggregate affected ids identically after reopen` (RV13-11). Put group members on different nodes; undo, redo with a supplied public ID, close/reopen fake IndexedDB, retry identical redo. Preserve public txnId, complete affected list and settlement (seq, epoch, outcome, skipped). A reopened receipt may correctly report `local: persisted` rather than the original volatile hint.
- [ ] **Host group names cannot impersonate internal receipt metadata** — A:123, `public history group metadata cannot absorb ordinary host group` (RV13-14). Complete a grouped undo under ID `request`; commit an unrelated ordinary write under undoGroup `hundo:request`; reopen and retry the original request. Its affected IDs and sequence must not absorb that later write. Include `hredo:` as another ordinary host string; the new design needs neither prefix interpretation nor reconstructed public groups.
- [ ] **Failed persistence rolls back history metadata and notifications** — O:187, `probe failed undo rolls back target metadata and notifies subscribers`. Inject QUOTA on the history write. Verify original scene, undo target and empty redo stack are restored, and optimistic/correction target notifications occur. Keep the failure distinct from a pipeline-rejected history request, which is a journaled `noop` under ruling 3.

### Keep the fixture, replace the obsolete expectation

- [ ] **Stored noop settlement retry** — O:149, `probe replayed noop settlement survives reopen` (RV13-07). Its old cross-actor conflict cannot produce a local selective noop now. Instead make the **current top entry's inverse fail pipeline/domain validation**, then retry that history request with the same ID after IndexedDB reopen. Assert identical `noop`, problem-derived skipped reasons, seq and epoch, and unchanged scene. The existing R-19 domain-rule fixture is suitable for creating the rejection.
- [ ] **Atomic group persistence and failure recovery** — A:130, `partial group persistence does not turn failed aggregate into successful dedup` (RV13-15). Replace rejection of `u/1` with rejection/abort of the single write `u`. Assert no member effect, no partial `undoneBy` updates and no success journal survive; the scene and history targets return to the pre-request state. Reopen must never synthesize successful completion for work absent from storage. A later successful attempt must reverse the entire entry, never a committed prefix.
- [ ] **One grouped request, one journal identity** — N:140, `new: group member count order chaining and grouping survive backend writes`. Retain the three-member fixture and inverse/forward ordering assertions, but invert the storage assertions: one pipeline call, one write, one public journal ID, all member flags updated atomically; **no derived IDs or per-member dependency chain**.
- [ ] **Public-ID idempotency after later work** — N:135, `new: retry of internal grouped txn does not replay its effect in live session`, and A:141, `derived id retries survive reopen without replay` (RV13-10). Retarget both to the **public undo request ID and original history payload**. After undo and a later y=99 write, same-ID retries live and after reopen return the old receipt without unsetting y again. A changed payload under that same public ID returns ID_REUSE. There is no derived receipt to retry now.
- [ ] **Slash/suffix host IDs are not internally allocated** — N:117, `new: grouped history internal ids cannot collide with committed host ids`. Keep pre-existing `undo-request#1`; add pre-existing `undo-request/0`. A new public undo ID `undo-request` must not collide with either because no member IDs are generated. Preserve ordinary same-ID/different-payload rejection separately.
- [ ] **Props-prefix scene round-trips** — O:106, `probe props prefixes ${reverse}` (two cases). Keep both child-path→parent-path and parent-path→child-path data sequences, but undo strictly from the top, in reverse order, then redo forward. Assert complete nested props snapshots; remove write-key conflict and selective noop assertions.
- [ ] **Edge body/property scene round-trips** — O:112 and O:118, the two edge-body versus field-edit probes (RV13-01). Keep both operation orders; undo/redo each top entry and compare full edge body/props. An older transaction cannot be selectively undone underneath the newer entry.
- [ ] **Delimiter-bearing text identities** — O:134, `probe distinct part text addresses do not collide` (RV13-05). Retain nodes `a:b` and `a`, parts `p` and `b:p`, and distinct text values. Write them under a reachable linear stack and undo/redo top-first. Verify each actual model text key and full scene; no write-key identity machinery remains to test.
- [ ] **Independent and same-part text edits** — O:170, `probe part text same key protected and unrelated key independent`. Retain the two part fields and a later rewrite of one. Undo the later edit, then the prior multi-field entry; redo both. Each step restores its whole snapshot. Drop the old `partial` assertion.
- [ ] **Whole placement and pose** — O:176, `probe pose is protected when later order-only place occurs`. Keep a pose-carrying place followed by an order-only place. Undo the newest first: retain the moved pose while restoring its preceding order; undo the first next: restore original pose and placement together. Redo forward. Assert parent/order/pose at every boundary.
- [ ] **Top actor guards, creation and deletion** — O:124 `probe undo creation preserves newer edits`, O:129 `probe newer deletion does not resurrect node`, N:112 `new: initial descendants protect parent without blocking unrelated inverses`, N:122 `new: creation with later moved-in child blocks removal`, and N:145's `child`/`edge` cases. Preserve all six fixtures. After Bob's newer ordinary edit, Alice's undoTarget must be **null**; submitting Alice's stale target must be rejected as non-current, leaving the whole board unchanged. Do not expect selective removal, `partial`, or `changed since`. After legally unwinding newer entries, verify creation/tree/edge inverses restore complete snapshots without resurrecting independently deleted objects out of order.
- [ ] **Repeated creation with later child edit** — A:137, `creation redo then undo preserves newly edited original descendants`. Keep the parent/child/unrelated-root creation and its initial undo/redo. Bob's subsequent child edit prevents Alice from targeting the older creation at all. Test the null target/rejection; after Bob legally undoes that top edit, test Alice's reachable whole-entry undo. Replace the old protected-subtree `partial` expectation.
- [ ] **Actor switching and redo-stack order** — N:105, `new: redo preserves another actor later undo`, and A:116, `cross actor redo must remain a later write` (RV13-08/13). Keep the Bob B / Alice A fixture and reopen transitions. After undo A and undo B, B is on top of the redo stack: explicitly reject an attempt to redo A out of order. Redo B then A in legal stack order and verify snapshots. In the original A:116 sequence, redo A after redo B is now a **legal linear redo**, so its old expected noop must be removed. Do not restore selective history-record blocking.

### Fixtures requiring a coordinator-defined policy, not the old assertion

- **Interleaved/reused undoGroup** — O:156, `probe interleaved groups never overwrite an active other group`: G1 sets x=1, H1 sets x=2, G2 sets x=3 using group IDs G/H/G. Preserve this fixture for the rewrite, but the old selective `partial` result is superseded. Ruling 3 does not say whether noncontiguous reuse is rejected or starts a fresh contiguous entry. Globally merging G1 and G2 across H1 is not an ordinary snapshot-cursor stack. Settle that grouping policy before assigning the expected cursor transitions; test that unrelated H is not silently crossed.
- **History retention boundary** — O:140, `probe 200 window ordinary bound`. Ruling 3 supersedes old items 1–3, and `contracts.md` says retention is not drafted. Do **not** port “exactly 200 undos, then null” as a current requirement. Keep the 201-write fixture as a long-stack stress case and apply the newly specified retention policy if/when one exists.

### Redesign coverage to add alongside the ported probes

These are requirements from ruling 3, **not previously executed verifier probes**:

- Seeded model checking of **500 random sequences** of ordinary commits, undo, redo and reopen against canonical scene snapshots plus a cursor; compare after every step and print seed/operation trace on failure. Include the repeated-cycle and large-group fixtures above in the generator's reachable operations.
- An ordinary commit by **any actor**, not only the actor who undid, clears the redo stack; the latest ordinary board entry belonging to another actor makes undoTarget null.
- A grouped pipeline rejection yields a whole-entry journaled `noop` with the domain problem's reason, with no local `partial` result. Verify one pipeline invocation and one atomic backend write on the success and rejection paths.

The old selective-prefix/edge/text/descendant/last-writer assertions belong to a future shared-authority verifier, not the rewritten local adapter. Likewise, per-member writes, member receipt deduplication and derived-ID collision behavior are retired; only their public-request integrity and atomicity concerns carry forward as listed above.
