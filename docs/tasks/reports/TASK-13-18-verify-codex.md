# TASK-13 / TASK-18 verification — Codex

## Verdict

**fail overall.** TASK-13's rewrite fixes the previously reproduced same-actor repeated-cycle, atomic-group and receipt-reconstruction failures, but two reachable linear-stack cases still fail. Its model check detects some mutations but is not an independent oracle. **TASK-18 passes the scoped functional verification**, with coverage limitations below; no ownership implementation defect was reproduced.

Reviewed the uncommitted local adapter/history/backends/ownership changes and demo integration against TASK-13 ruling 3 and TASK-18. This report does not reimpose selective personal undo on local history.

## Done-check output

| Command                                                                                                                                                               | Observed result                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `npx vitest run packages/local apps/demo`                                                                                                                             | Exit 0; **6 files, 63 tests passed** (61 local, 2 demo)                |
| `npm run typecheck -w @blanco/local`                                                                                                                                  | Exit 0; no diagnostics                                                 |
| `npm run typecheck -w @blanco/demo`                                                                                                                                   | Exit 0; no diagnostics                                                 |
| `npx eslint packages/local apps/demo --max-warnings 0`                                                                                                                | Exit 0; no diagnostics                                                 |
| `npx prettier --check packages/local apps/demo`                                                                                                                       | Exit 1; only generated `apps/demo/test-results/.last-run.json` flagged |
| `npx prettier --check packages/local apps/demo/src apps/demo/e2e apps/demo/package.json apps/demo/tsconfig.json apps/demo/index.html apps/demo/playwright.config.mjs` | Exit 0; all checked source/config files formatted                      |
| `npm run e2e -w @blanco/demo`                                                                                                                                         | Exit 0; **3 passed (8.2s)**                                            |

The browser suite ran against the real local Vite server and Chromium, with permission to bind the server port. It covers editing/dragging, ordinary reload retaining data and becoming writable without the fifteen-second workaround, a second tab opening read-only, and that tab becoming writable after the first closes and it reloads. I did not change source or format generated test artifacts. The reported 70-test total in the TASK-18 implementation report is not the current combined total.

Independent probes and mutations used a copied local implementation at:

`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-18-verify-903we2mp`

External probes: **30 passed, 2 failed (32 total)**. Output: `/tmp/task13-18-probes.log`.

```sh
node /Users/julianshen/prj/blanco/node_modules/vitest/vitest.mjs run \
  --root /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-18-verify-903we2mp \
  --config /var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task13-18-verify-903we2mp/vitest.config.mjs \
  src/probes.test.ts
```

Expected exit 1, for the two defects below. Mutation driver: `/tmp/task13-18-mutants.py`; logs are in the copy. The constant-token mutation was also run separately against the supplied ownership tests and my same-tab-ID probe. Every mutation was restored. Final byte comparison found no drift between the copied local source/tests and the reviewed checkout.

## Invariant coverage

### Linear undo rewrite

| Invariant                                                                               | Test/evidence                                                                                                                                                     | Can it fail?                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Newest live board entry; only its actor may undo                                        | Existing `enforces 200-record ordinary window, actor ownership, and rollback notifications`; six external newer-actor edit/deletion/child/edge/move-in/tree cases | Yes: removing actor check is killed. External stale targets reject and leave full scene unchanged.                                                                                                                                                                                       |
| Top redo entry, including actor switches                                                | Existing ordinary-write-clears-redo test; external legal Bob/Alice unwind/reapply sequence                                                                        | External case **fails**, RV13-16. Existing tests use one actor for redo stacks.                                                                                                                                                                                                          |
| Ordinary commit clears redo                                                             | Existing `a new ordinary transaction after an undo clears the redo target`; external public retry after new ordinary edit                                         | Pass for exercised cases. Cross-actor clearing follows the unconditional ordinary-record check on inspection.                                                                                                                                                                            |
| Single-target and two-level repeated cycles                                             | Existing `RV13-03 & RV13-12...`; rerun prior single-target and three-round/reopen probes                                                                          | Pass. Unlike the previous design, second-cycle undo works.                                                                                                                                                                                                                               |
| Own-undo tombstones permit creation redo                                                | Existing `RV13-04...`; rerun prior creation probe                                                                                                                 | Pass, including repeated creation in the implementation test.                                                                                                                                                                                                                            |
| A group is one linear entry                                                             | Existing three-member round-trip; external oversized group                                                                                                        | Contiguous groups pass. Reused group across a newer actor's entry **fails**, RV13-17.                                                                                                                                                                                                    |
| One request, one atomic write; no derived IDs                                           | External group-write-failure/count probe; adapter inspection                                                                                                      | Failed group invokes one backend write, rolls back all effects, leaves no persisted undo/member flags, and can complete after reopen. Implementation has one pipeline call for a nonempty history plan and one pending write; no member-ID generation. Empty inverse skips the pipeline. |
| Large local inverses                                                                    | Existing `RV13-06 & R-24...`; rerun external 150-operation group and 200-operation locked-node inverse                                                            | Pass.                                                                                                                                                                                                                                                                                    |
| Pipeline rejection means whole noop with reason; no partial                             | Existing R-19 WIP-limit test; external dynamic-limit noop retry                                                                                                   | Pass; rejection preserves scene and persisted noop settlement. No selective partial branch remains.                                                                                                                                                                                      |
| Stored settlement and affected IDs survive reopen                                       | Existing `RV13-07 & RV13-11...`; prior fake-IndexedDB group retry and second reopen probes                                                                        | Pass. Host `hundo:request` group-name alias no longer corrupts a public receipt.                                                                                                                                                                                                         |
| Public same-ID retry has one effect                                                     | External live/reopened retry after y=99, plus changed-payload retry                                                                                               | Pass: retains y=99, old settlement/affected, and rejects changed payload.                                                                                                                                                                                                                |
| Failed undo restores target metadata and notifies                                       | Rerun original rollback/notification probe and new grouped failure probe                                                                                          | Pass.                                                                                                                                                                                                                                                                                    |
| Props prefixes, edge bodies, part-text identity and whole placement survive linear undo | External adapted prefix tests (both directions), edge/property tests (both directions), delimiter-bearing part text and pose/order restoration                    | Pass. These now undo top-first and compare snapshots; no obsolete selective partial expectations.                                                                                                                                                                                        |
| Current-target and mixed-history validation                                             | Existing `rejects non-target history ops...`                                                                                                                      | Directly asserts RULE_VIOLATION and VALIDATION.                                                                                                                                                                                                                                          |
| 500 seeded sequences against a reference cursor                                         | Existing `core model check: 500 random sequences of 25 steps...`                                                                                                  | Partly effective: three model mutants killed, three survive. See RV13-18.                                                                                                                                                                                                                |

### Web Locks ownership

| Invariant                                           | Test/evidence                                                                                                                          | Can it fail?                                                                                                                       |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Acquired Web Lock permits unexpired-lease takeover  | Existing ownership test for both memory and fake IndexedDB                                                                             | Yes: disabling forced takeover kills the tests.                                                                                    |
| Failed claim opens read-only                        | Same two unit tests; real two-tab browser test                                                                                         | Pass.                                                                                                                              |
| Higher fencing token protects against stale writers | Existing tests reject old tab's write; new same-tab-ID probe explicitly compares tokens on both backends                               | Real code passes. Existing suite survives constant-token mutation because old/new tab IDs differ; external same-tab test kills it. |
| Stale close cannot release successor lease          | New same-tab-ID takeover/close probe on both backends                                                                                  | Pass: successor can still commit after old session closes.                                                                         |
| Nonwaiting acquisition and held-lock lifetime       | Existing `webLocksOwnership uses ifAvailable...`                                                                                       | Pass; explicit close-release mutant killed by memory/IndexedDB ownership tests.                                                    |
| Waiting acquisition is bounded at two seconds       | New fake-timer timeout probe                                                                                                           | Pass: still pending at 1999ms, null and aborted at 2000ms. No supplied test covered this branch.                                   |
| Grant during wait remains held past timeout         | New delayed-grant probe                                                                                                                | Pass: acquired at 100ms, still held after 2500ms, then releases; double release is safe.                                           |
| Failed/aborted open cleans up claim and lease       | New failed-load and abort-during-load probes                                                                                           | Pass: release called once, next lease can be acquired.                                                                             |
| No ownership option retains prior lease behavior    | Existing local/backend tests and code branch                                                                                           | Pass in scoped suite.                                                                                                              |
| Ordinary reload; second-tab handoff                 | Three real Chromium tests, especially `D-03, TASK-18: reload stays writable via Web Locks; second tab is read-only until first closes` | Pass. Demo removes expiry retry and supplies ownership only when Web Locks exist.                                                  |

## Mutants

All modifications were made only in the temporary copy. Model-only rows ran with `-t 'core model check'`; survival there is **not** a claim that every focused unit test would also pass.

| ID  | Temporary mutation                                    | Tested against           | Result                                                    |
| --- | ----------------------------------------------------- | ------------------------ | --------------------------------------------------------- |
| U1  | Undo plan returns no operations                       | Model check alone        | **Killed**                                                |
| U2  | Redo plan returns no operations                       | Model check alone        | **Killed**                                                |
| U3  | Reduce undo window from 200 to 1                      | Model check alone        | **Survived**                                              |
| U4  | Discard every ordinary `field.set` before applying it | Model check alone        | **Survived**                                              |
| U5  | Never expand undo groups                              | Model check alone        | **Survived**                                              |
| U6  | Do not clear undone flags on redo                     | Model check alone        | **Killed**                                                |
| U7  | Remove undo target's actor restriction                | Full supplied undo tests | **Killed**                                                |
| O1  | Take lease without force after acquiring ownership    | Supplied ownership tests | **Killed**                                                |
| O2  | Memory backend always issues token 1                  | Supplied ownership tests | **Survived**; **killed** by new external same-tab-ID test |
| O3  | Do not release ownership handle on session close      | Supplied ownership tests | **Killed**                                                |

This exercises more than five independently meaningful invariants. The O2 survivor is a coverage deficiency, not an implementation failure: both actual backends increment tokens correctly in my probe.

## Defects

### RV13-16 — P2: legal redo after an actor switch is hidden by a completed redo record

**Location:** `packages/local/src/undo.ts:38–46`, especially the actor check before determining whether a history record is still an active redo-stack entry.

Ruling 3 says “Redo target: the top of the redo stack.” Completed redo records are not entries still waiting on that stack.

**Reproduction:** seed `a` without x. Close/reopen the same backend between actor changes:

```text
Bob:   B = set x=1
Alice: A = set x=2
Alice: undo A       -> x=1
Bob:   undo B       -> x absent
Bob:   redo B       -> x=1
Alice: query redoTarget(); redo A
```

**Expected:** A is the remaining top redo entry; Alice may redo it to x=2.

**Observed:** Alice's redoTarget is null. `findRedoTarget` stops at Bob's completed redo record merely because its actor differs, before reaching Alice's still-undone A. This is the legal linear adaptation of the previous cross-actor history probe, not a request for selective redo.

**Suggested fix:** reconstruct the active redo stack first, removing consumed/cancelled history entries, then apply the actor policy to the actual top entry. Keep rejection of an attempt to skip a different actor's still-active top entry. Add the sequence above with reopen transitions.

### RV13-17 — P1: noncontiguous group reuse crosses another actor's live entry and erases it

**Location:** `packages/local/src/undo.ts:64–78`, global same-group filtering.

The redesign requires a linear stack whose undo target is the newest live ordinary board entry owned by the session actor. Group membership cannot silently jump across a different live entry.

**Reproduction:** seed node `a`; commit sequentially, closing/reopening between actors:

```text
Alice: G1, undoGroup=g, set x=1
Bob:   H,               set x=2
Alice: G2, undoGroup=g, set x=3
Alice: undo G2
```

**Observed:** the planner selects both G2 and G1 from the entire journal. Applying their inverses produces **x absent** and marks both G records undone, while Bob's H remains live. Bob's x=2 was erased despite never being the actor's undo target. This is not the preceding scene of a linear stack entry.

**Expected:** either reject noncontiguous reuse when committing it, or treat G2 as a fresh contiguous entry and restore x=2. Do not cross H silently. The earlier probe handoff explicitly identified this policy as needing a decision; the rewrite instead retains the old global grouping behavior.

**Suggested fix:** define group boundaries for a linear history and enforce them at write/target construction. Group only an uninterrupted compatible run, or reject an attempt to reopen a closed group. Include other-actor interleaving, same-actor interleaving and group reuse after undo/redo. Do not reintroduce write-key filtering.

### RV13-18 — P2: the required model check derives its oracle and transition availability from the implementation

**Location:** `packages/local/src/undo.test.ts:538–575`.

The test really executes 500 seeded sequences, and it catches missing undo/redo effects. However:

- After an ordinary write, the expected snapshot is copied from `session.snapshot()` (line 558). Dropping **all ordinary property writes** leaves all expected snapshots equally empty, and the model check still passes.
- Undo/redo advance the reference cursor only if the implementation reports a non-null target (lines 563–564, 571–572). Reducing undo depth to one silently suppresses expected transitions instead of failing the oracle; the model check passes.
- Each generated group ID contains the unique step number. No two transactions share a generated group. Disabling grouping entirely survives the model check.
- All sequences use one actor and at most 25 random steps. They cannot expose the two actor/group defects above.

**Suggested fix:** maintain independent reference scenes, entry IDs/groups, actor ownership, cursor and expected availability. Apply generated ordinary edits to the reference, not by copying the system result; assert target availability before deciding whether an operation is valid. Generate actual multi-member groups, actor switches and applicable boundary cases, and print seed plus operation trace on failure. Retain the snapshot comparisons and reopen transitions; they already kill U1/U2/U6.

## Rule violations and design notes

- I changed only this report as a source file. All extra scripts/tests/mutants live outside the repository; no repository symlinks were created. The requested browser run generated its normal ignored test results and existing screenshot artifact.
- Reviewed changes add no package dependency and do not modify protected `store.ts` or session declarations. The optional ownership interface and backend force parameter are specifically authorized by TASK-18. Web Locks/AbortController use belongs to the browser local adapter, not a pure model/rules package. No new module-level mutable ownership/history state was found.
- TASK-18's scope paragraph names demo `src/`, while its explicit test requirement names `e2e/`; the e2e change is necessary to that explicit requirement and is not treated as unauthorized scope expansion.
- The local adapter no longer has write-key scanning or derived history member IDs. The previous metadata-prefix contamination and committed-prefix-as-success reproductions now pass under the new single-write design.
- **Retention needs coordinator confirmation:** `MAX_UNDO_WINDOW=200` and its test remain, even though ruling 3 supersedes the old targeting rules and the probe handoff explicitly said not to preserve the old exact-200 assertion without a new retention policy. `contracts.md` still says retention is not drafted. I did not silently turn this ambiguity into a new required cutoff.
- The ownership two-second wait is explicitly draft in TASK-18 and is implemented and tested as such. Failed-load cleanup and lease fencing remain separate from browser lock ownership, as required.

## Not checked

- Physical-device behavior, WebKit/Firefox, real browser process crashes, bfcache restoration, quota eviction and power-loss durability were not tested. Page close/reload and fake-IndexedDB failure tests do not prove crash recovery.
- Mixed hosts that do and do not participate in Web Locks, lock-name isolation across separately named databases, and arbitrary third-party ownership implementations were not exhaustively tested.
- No independent pipeline-call spy was installed; the single invocation for nonempty history plans was inspected, while one-write atomicity was independently counted and fault-injected. Empty inverse requests currently bypass the pipeline.
- The two failing external cases were run against the unchanged temporary snapshot; final comparison confirmed it matches the reviewed checkout. No fixes were applied.
