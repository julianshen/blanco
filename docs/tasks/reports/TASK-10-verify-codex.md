# TASK-10 verification — Codex

## Verdict

**Fail: fixes required.** The completed live tree passes all scoped checks, and independent probes confirm success waits for transaction completion, stale writers are fenced inside the write transaction, incremental writes/deletions work, and asynchronous write failure rolls back all stores. Four problems remain: asynchronous quota errors lose their code, lease-write quota is misclassified at open, plugin references disappear on reopen, and blocked opens can leak a later successful connection.

The tab-only fallback was still being edited when verification began. It was reviewed after the implementer updated the report and finished the change; its normal failing-open scenario passes. Interim lint/test failures during that work are not counted as final defects.

## Done-check output

Final independent live-tree checks:

```text
npx vitest run packages/local
Test Files  2 passed (2)
Tests       42 passed (42)
(exit 0)

npm run typecheck -w @blanco/local
> @blanco/local@0.0.0 typecheck
> tsc --noEmit -p tsconfig.json
(exit 0)

npx eslint packages/local --max-warnings 0
(no output; exit 0)

npx prettier --check packages/local
Checking formatting...
All matched files use Prettier code style!
(exit 0)
```

Read the brief, coordinator ruling, implementer report including its new Fixes section, storage layout and relevant local storage/reopen/write-group specifications. Inspected git status/diff and read untracked idb files directly. The final idb-backend.ts, idb-backend.test.ts, adapter.ts and backend.ts match the temporary verification snapshot byte-for-byte.

Temporary evidence directory:
`/var/folders/01/x4fhx8192jx00x8pd_1g63180000gn/T/task10-verify-mvsi7stv`.

Each mutation has copied local source, an isolated Vitest config and result.txt. `baseline/src/probes.test.ts` and `probes-result.txt` contain eight additional probes: four pass, four fail. Only the temporary directory contains a verification-created node_modules symlink; none was created in the repository.

## Invariant coverage

Names below refer to idb-backend.test.ts unless stated otherwise. It has the 10 shared defineAdapterContract tests and seven storage/fallback tests.

| Invariant                                                               | Existing test                                                                                                                          | Can it fail / independent evidence                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared session contract against actual IndexedDB backend                | `local IndexedDB adapter` (10 shared tests)                                                                                            | Yes: sync submit, immutable snapshots, local notifications/cleanup, seq/pending, same-ID/in-flight retry, rejection, repeated close, presence and text replace.                                                                                                                    |
| One-node change on 1,000-node board writes exactly one node             | `writes only affected nodes on a 1,000-node board`                                                                                     | Yes: wraps put and counts exactly one. Writing all nodes mutant killed.                                                                                                                                                                                                            |
| Only affected edge records written                                      | None specific                                                                                                                          | Source uses the affected-ID set for both stores. Existing test counts nodes only.                                                                                                                                                                                                  |
| Removed nodes/edges deleted                                             | None in IndexedDB suite                                                                                                                | Added direct backend probe deletes one of each and confirms both absent on reload; passes.                                                                                                                                                                                         |
| Board/journal/private writes and object changes commit atomically       | Quota rollback test, private-state test                                                                                                | Existing quota throw occurs before board put returns, so it does not establish late-request rollback. Added asynchronous node-request quota probe verifies old head, one journal entry and old private value all survive; passes atomicity assertions, fails error-code assertion. |
| Database name/version match constants                                   | Raw-record test opens LOCAL_DB_NAME/LOCAL_DB_VERSION                                                                                   | Indirectly covered; custom database name not covered.                                                                                                                                                                                                                              |
| Every LOCAL_STORES store, key path and index is created                 | Raw-record test partial                                                                                                                | It inspects a few fields, not every key path/index. No-indexes mutant survives. Added full metadata probe passes.                                                                                                                                                                  |
| No module-level mutable state / injected fresh factory                  | Tests use fresh factories                                                                                                              | Source state is per createIndexedDbBackend invocation; no global mutable backend cache found.                                                                                                                                                                                      |
| Apply scope includes WRITE_GROUPS.applyTransaction plus leases          | None explicit                                                                                                                          | Added wrapper checks write transaction contains leases; passes. Read and writes are performed through that same tx.                                                                                                                                                                |
| Token checked inside the transaction before writes                      | Existing fencing test partial                                                                                                          | Existing test renews A after takeover, making A read-only without trying a stale write. Removing applyTransaction's lease token/tab checks survives all 17 IDB tests. Added direct stale-claim write fails UNAVAILABLE and preserves head; passes.                                 |
| Successful apply resolves only on complete                              | `hard rule 8: applyTransaction does not resolve until transaction oncomplete fires`                                                    | Yes: early body-success mutant killed. Existing test observes events but does not actually delay complete. Added wrapper withholds the oncomplete callback; promise remains unresolved until released. Passes.                                                                     |
| QuotaExceededError maps to QUOTA                                        | `maps QuotaExceededError to QUOTA and rolls back pending suffix while keeping prior commit`                                            | Yes for synchronous put throw; mapping mutant killed. Asynchronous request error fails probe, IDB10-01.                                                                                                                                                                            |
| Other transaction abort/error maps to UNAVAILABLE                       | No general abort/error test                                                                                                            | Fencing creates explicit UNAVAILABLE. Generic asynchronous nonquota errors are mapped by source but not separately injected.                                                                                                                                                       |
| Pending suffix rolls back; earlier commit remains                       | Quota test                                                                                                                             | It verifies both later receipts fail and current node remains at prior value; only second receipt's code is asserted. Does not reopen after this failure or assert one correction event. Additional direct backend late-error probe checks durable rollback.                       |
| Read all relevant stores in REOPEN_ORDER using one readonly transaction | None explicitly checks order/scope                                                                                                     | Source issues requests in declared order within one runTx; snapshot/journal/private state reconstructed. Outbox/assets/drafts are read but not replayed in this local-only task.                                                                                                   |
| Board isolation and compound-key ranges                                 | None specific                                                                                                                          | Added global-IDBKeyRange branch probe with boards `b` and `b😀` passes. Existing Node tests otherwise use getAll plus board filtering.                                                                                                                                             |
| Scene equality across reopen                                            | `fences competing tabs, enforces idempotency across reopen, and preserves scene equality`                                              | Yes for node-only scene without plugin metadata or assets. Plugin references fail IDB10-03; assets exclusion is accepted.                                                                                                                                                          |
| takeLease/renewLease atomic read/write                                  | Fencing test indirectly                                                                                                                | Source uses one leases readwrite transaction for each. No concurrent-acquisition race test.                                                                                                                                                                                        |
| Expired takeover increments token                                       | Fencing test partial                                                                                                                   | Exact-expiry takeover covered, but token value is not asserted. Removing increment survives. Added direct takeover probe asserts token +1 and passes.                                                                                                                              |
| Live competing tab opens read-only                                      | Fencing test                                                                                                                           | Yes, exact status assertion.                                                                                                                                                                                                                                                       |
| Same-ID/digest across reopen; changed digest rejected                   | Fencing test and shared contract                                                                                                       | Yes at adapter journal cache. Ignoring backend digest mismatch survives. Added direct backend collision returns ID_REUSE and passes.                                                                                                                                               |
| Raw records match declared layout                                       | `persists store.ts record shapes and privateState writes/deletes across reopen`                                                        | Partial: casts results to declared types and checks selected fields; does not check complete record keys, edge record shape or absence of extras. Code constructs declared records.                                                                                                |
| Private state survives reopening; null deletes                          | Same raw-record/private test                                                                                                           | Yes: counter becomes 2 after reopen and 1 after clear. Dropping loaded private state and ignoring deletion mutants both killed.                                                                                                                                                    |
| Open failure returns UNAVAILABLE                                        | `load returns UNAVAILABLE when indexedDB.open fails or is blocked`                                                                     | Tests only a synchronous open throw, despite its name.                                                                                                                                                                                                                             |
| Blocked open returns UNAVAILABLE                                        | None existing                                                                                                                          | Added synthetic blocked event passes rejection, but late-success cleanup fails IDB10-04. No real blocked browser-upgrade test.                                                                                                                                                     |
| UNAVAILABLE takeLease opens fresh tab-only session                      | `arch p12: failing indexedDB.open falls back to a tab-only session with export; a second adapter starts empty; QUOTA still fails open` | Yes: edits settle applied, status remains durable:false/tabOnly:true, export retained and second session empty.                                                                                                                                                                    |
| UNAVAILABLE load releases lease and opens tab-only                      | None specific after ruling                                                                                                             | Source implements it. local.test.ts's failed-load test now injects QUOTA, not UNAVAILABLE, so does not exercise the new load fallback.                                                                                                                                             |
| QUOTA / other problems at open still reject                             | Fallback test plus local.test.ts failed-load test                                                                                      | Synthetic takeLease QUOTA and load QUOTA covered; actual IDB lease quota becomes UNAVAILABLE, IDB10-02.                                                                                                                                                                            |
| Tab-only sessions never claim durability                                | Fallback test                                                                                                                          | Asserts before and after settled writes; source status branch always returns durable:false while open.                                                                                                                                                                             |

## Mutants

Nine independent idb-backend.ts mutations were tested against the 17 IndexedDB tests only. The unchanged baseline passes 17/17. The memory-backend suite was excluded from this experiment because its test was being updated for the concurrent fallback ruling; the final complete 42-test live suite was run separately.

| Mutation                                                                         | Result                    |
| -------------------------------------------------------------------------------- | ------------------------- |
| Resolve runTx on body fulfillment instead of waiting for complete                | **Killed**, 1 test fails. |
| Remove lease token and tab checks from applyTransaction (retain board-ID checks) | **Survived**, 17/17 pass. |
| Map quota to UNAVAILABLE                                                         | **Killed**, 1 test fails. |
| Write all scene nodes rather than affected IDs                                   | **Killed**, 1 test fails. |
| Return empty privateState from load                                              | **Killed**, 1 test fails. |
| Ignore null private-state deletion                                               | **Killed**, 1 test fails. |
| Keep old token rather than incrementing on takeover                              | **Survived**, 17/17 pass. |
| Skip all createIndex calls                                                       | **Survived**, 17/17 pass. |
| Treat every existing journal digest as equal                                     | **Survived**, 17/17 pass. |

Five independent invariants have demonstrated kills. Four survivors expose gaps in storage-level verification even though direct probes confirm the current fencing, indexes and digest implementation work.

## Defects

### IDB10-01 — Major: asynchronous quota error returns UNAVAILABLE

**Location:** idb-backend.ts runTx, especially transaction.onerror (lines 105–110), and applyTransaction's error mapping.

**Requirement:** TASK-10 requires QuotaExceededError to map to QUOTA. Distinguishing a storage-full failure from generic unavailability is part of the local save/error behavior.

**Minimal reproduction:** commit transaction 1. In transaction 2, wrap the nodes store put so its request's queued operation asynchronously throws `new DOMException("quota", "QuotaExceededError")`. Let IndexedDB dispatch the request error and transaction abort normally. Await applyTransaction.

Expected: `{ok:false, problem:{code:"QUOTA", ...}}`. Actual: `UNAVAILABLE`.

The temporary probe replaces the queued operation in fake-indexeddb's transaction request queue, rather than throwing from put itself. This deliberately tests the normal asynchronous error-event path that the submitted synchronous-throw test misses. Before asserting the error code, it verifies that head, journal count and private state remain at transaction 1; atomic rollback succeeds.

**Cause:** the request error bubbles to transaction.onerror before transaction.error is populated by the default abort action. The code sets settled immediately, sees neither bodyError nor tx.error for an unawaited put, and rejects with a new generic Error. The later abort, which has the quota cause, is ignored.

**Suggested fix:** capture the request's error from the bubbling error event and/or wait for transaction abort before rejecting, preserving the original error name. Continue resolving success only on complete. Add an asynchronous quota regression after some writes have already succeeded, with assertions for both receipt codes and durable reopen state.

### IDB10-02 — Medium: quota while acquiring a lease incorrectly selects tab-only fallback

**Location:** idb-backend.ts takeLease catch returns UNAVAILABLE for every transaction failure; renewLease has the same broad mapping. adapter.ts now falls back on takeLease UNAVAILABLE.

**Requirement:** the coordinator ruling says QUOTA at open still fails open; only UNAVAILABLE selects a tab-only session.

**Minimal reproduction:** wrap the leases store so its put throws QuotaExceededError during the initial takeLease. Actual takeLease returns UNAVAILABLE, not QUOTA. Passing this backend to the adapter therefore follows its UNAVAILABLE fallback branch instead of reporting the quota failure. The existing fallback test supplies an already-classified QUOTA Result from a replacement backend method and cannot catch this loss in the real IDB backend.

**Suggested fix:** preserve quota error classification in the lease transaction catches, not just applyTransaction. Test through createIndexedDbBackend and createLocalAdapter together. Keep genuinely disabled/blocked open failures mapped according to the brief's UNAVAILABLE rule.

### IDB10-03 — Medium: reopen drops Scene.plugins

**Location:** idb-backend.ts load scene reconstruction (around lines 202–211).

**Requirement:** reopen correctness and preserved document/plugin-version metadata. The coordinator explicitly accepted assets:[] until assets are enabled, but did not exempt plugin references.

**Minimal reproduction:** apply a TransactionWrite with:

```ts
board.pluginVersions = { "unknown.plugin": "2" };
scene.plugins = [{ id: "unknown.plugin", version: "2" }];
```

After successful commit, load the board. Expected scene.plugins equals that reference list; actual is undefined. The BoardRecord contains the version data, but scene reconstruction ignores it. The memory backend retains the supplied Scene, so backend behavior also differs.

**Suggested fix:** define and implement the BoardRecord.pluginVersions ↔ Scene.plugins mapping at the write/load boundary, preserving optional-field semantics when there are no references. Add reopen equality using plugin references, nodes and edges rather than only the current node-only seed.

### IDB10-04 — Medium: a blocked open can later leak its connection

**Location:** idb-backend.ts openDatabase, onblocked/onsuccess (lines 58–65), and getDb rejection reset.

**Requirement:** blocked opening returns UNAVAILABLE and the adapter may continue in tab-only mode; resources from the abandoned open must not remain active.

**Minimal reproduction:** injected factory returns a pending open request. Fire onblocked; backend.load returns UNAVAILABLE and clears its cached dbPromise. Later, set request.result to a connection and fire onsuccess. Expected the abandoned connection is closed; actual close call count is zero. The promise has already rejected, so resolve does nothing and no caller owns the connection.

**Impact:** retries can leave inaccessible connections alive, which can interfere with later upgrades/deletion. The named “fails or is blocked” test only exercises a synchronous throw and misses this sequence.

**Suggested fix:** track whether the open was abandoned/settled and close any late successful connection. Install a versionchange handler that closes cached connections and invalidates the cache as appropriate. Add blocked-then-success and retry tests; verify the actual browser lifecycle separately.

## Rule violations

- The only repository write from this verification is this report. No implementation, declarations, dependency file or concurrent work was altered. Report formatted with Prettier as requested.
- The fake-indexeddb development dependency is explicitly authorized by TASK-10. It is present in packages/local/package.json and the installed dependency tree. Its package/lockfile changes became committed while verification was underway; the initial status showed the package modification.
- store.ts is unchanged in the inspected working diff. TransactionWrite's affected/removed additions are explicitly authorized. Their enclosing interface has a draft comment, though the new properties have no individual tags.
- Adapter/local.test.ts changes match the completed fallback ruling. memory-backend.ts has no working diff; ignoring incremental write sets there is permitted.
- No module-level mutable backend state or array-index object identity found. This package is allowed DOM/IndexedDB types. No unexpected Konva, React, Yjs or Node runtime dependency was introduced.
- A pre-existing untracked recursive symlink was observed: `packages/local/local -> /Users/julianshen/prj/blanco/packages/local` (mtime predates this verification). It is outside the task's src write scope. I did not create or remove it and cannot attribute its origin; the owner should remove it before finalizing the tree.
- Several storage-test names lack requirement-ID prefixes, and the blocked-open/durability test names overstate which event sequences they exercise. Coverage gaps are detailed above.

Draft-guess audit:

- Clearing tabId to an empty string while retaining the token on release implements the disclosed lease-release representation and preserves monotonically increasing tokens for normal nonempty tab IDs. A direct stale-claim probe confirms current takeover fencing works. Empty tab IDs/safe-integer token exhaustion are not specified or exercised.
- IDBKeyRange prefix lookup with a getAll/filter fallback is compatible with the injected factory boundary. The added Unicode board-isolation probe covers the global-range branch. The fallback scans unrelated board records and is less efficient, but filters before returning them.
- The temporary assets:[] reconstruction is accepted by the coordinator. It does not justify dropping plugin references.
- Tab-only behavior is now implemented, superseding the original report's open-failure limitation. The final reported 42 tests and scoped checks were independently reproduced.

## Not checked

- No real browser disk durability, physical quota exhaustion, cross-process tab scheduling, browser-specific transaction lifetime behavior or blocked upgrades. The asynchronous quota probe exercises fake-indexeddb's actual error/abort event ordering via a test-only queued-operation hook.
- No shared outbox/draft recovery, asset blobs or migrations; these remain outside the local-only backend stage. load reads those stores but returns the local confirmed snapshot/journal/private state.
- No exhaustive crash injection at every individual request. The delayed-completion and late-request-abort probes cover the principal durable-success and atomic-failure boundaries.
- No exhaustive lease concurrency stress test or database connection disposal API review. The backend interface has no explicit close method; late abandoned-open cleanup is nevertheless actionable within openDatabase.
- No root-wide check. The four reproduced defects require implementation fixes and new regressions; five mutation kills do not establish exhaustive storage correctness.
