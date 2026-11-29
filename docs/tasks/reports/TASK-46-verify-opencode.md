# TASK-46 IndexedDB version-change verification

## Verdict

**Pass.** The old-tab versionchange path, the new-tab preflight and Web Lock ordering, the 5-second
blocked-open timeout, downgrade handling, in-flight commit/abort outcomes, queued-work fencing,
and the browser upgrade all behave as the brief requires. No defect was found in the TASK-46 code.

The reviewed files matched the working tree at the time of the copy by SHA-256. Tests ran in
`/tmp/blanco-task46-verify.kVTmL1`; mutations ran in `/tmp/blanco-t46-mut{1..5}.*`. Only this report
was written in the repository.

## Done-check output

| Command                                                                                               | Result                               |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `npx vitest run packages/local/src`                                                                   | 6 files passed, 81 tests passed      |
| `npx vitest run packages/local/src/idb-backend.test.ts -t "TASK-46"`                                  | 7 passed, 21 skipped                 |
| `npm run typecheck -w @blanco/local -w @blanco/demo`                                                  | both projects exited 0               |
| `npx eslint packages/local apps/demo/e2e/idb-upgrade.test.ts --max-warnings 0`                        | exit 0, no diagnostics               |
| `npx prettier --check packages/local apps/demo/e2e/idb-upgrade.* docs/tasks/reports/TASK-46-codex.md` | all matched files use Prettier style |
| `git diff --check`                                                                                    | exit 0, no diagnostics               |
| `npm run e2e -w @blanco/demo -- e2e/idb-upgrade.test.ts e2e/stage.test.ts e2e/start.test.ts`          | 12 passed (10.9s)                    |

The browser run included the TASK-46 two-page upgrade and the TASK-18 Web Lock regression tests.

## Invariant coverage

| Invariant                                                                                       | Test or evidence                                                                                                                                                                                                                                  | Can it fail?                                                                                              |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| An old v1 connection receives versionchange, closes, and reports read-only `"version"`          | `TASK-46: a v1 writer yields its browser lock to v2, which keeps its data`: v1 backend opens, writes, a v2 backend opens, the old status becomes `{kind:"read-only",reason:"version"}`, the status listener fires, and the old DB close spy runs. | Yes. Removing the version assignment leaves the old status `local`.                                       |
| The old tab keeps the old data and the v2 tab reads it                                          | The same unit case compares the old scene, journal, head and `next.snapshot().scene`; the v2 store exists; the new tab writes head 3. The browser test compares the old snapshot and a v2 edit after reload.                                      | Yes. Dropping the missing-store creation or the upgrade fixture breaks the snapshot/store equality.       |
| A write committed during versionchange may report success; an aborted write reports UNAVAILABLE | `TASK-46: an in-flight commit/abort…` holds the backend resolution until the transaction event; commit settles with seq 2, abort with UNAVAILABLE; the queued second write never starts; stored node, board head and journal agree.               | Yes. Removing the drain version checks calls `applyTransaction` twice and fails the apply-once assertion. |
| Queued work never reaches storage after versionchange                                           | The in-flight case asserts the second receipt is UNAVAILABLE and `apply` is called once; the v1-writer case submits after versionchange and asserts `applyTransaction` was not called.                                                            | Yes. The version checks in `drain` and `submit` are separately exercised.                                 |
| Later writes return UNAVAILABLE without touching storage                                        | The v1-writer test submits after versionchange and checks the problem code; the old `releaseLease`/`applyTransaction` spies remain untouched.                                                                                                     | Yes. Removing the `submit` version branch would reach the backend.                                        |
| The old tab releases its Web Lock but not its lease on invalidation                             | The v1-writer test records that the old lock can be acquired by v2 and that old `releaseLease` is not called; the new tab opens writable and writes.                                                                                              | Yes. Removing the lock release would block the new ownership claim or leave it read-only.                 |
| The new tab opens the layout before acquiring tab ownership                                     | The v1-writer test uses a v1 backend and a v2 backend with a shared Web Lock mock; the new session is local/durable and sees the old scene.                                                                                                       | Yes. Moving `prepare` after the claim leaves the old v1 connection holding the upgrade.                   |
| Blocked open waits 5 s, then fails with UNAVAILABLE and the older-tab message                   | `TASK-46: a blocked open is released/timed out…`: at 4,999 ms the open is unsettled; at 5,000 ms it fails with UNAVAILABLE and the message contains “older version”.                                                                              | Yes. The timeout and `onblocked` path are directly observed.                                              |
| A timed-out request does not perform a late upgrade                                             | The timed-out case closes the legacy connection after the failure and checks that the database remains version 1 without `txnDrafts`; a retry returns the same failure until the abandoned request finishes.                                      | Yes. Removing the abandoned-upgrade abort makes the DB version 2.                                         |
| A later request does not mask the blocked result or queue behind the abandoned open             | The same test opens again after the timeout, advances another 5 s, and observes UNAVAILABLE; after the legacy close the abandoned request finishes before a clean load.                                                                           | Yes. The kept rejected promise is removed if `clearOpen` is called for a blocked failure.                 |
| A downgrade fails with INCOMPATIBLE_VERSION and preserves data                                  | `TASK-46: downgrade…` creates a newer database, opens with the current code, asserts `ok:false` and `INCOMPATIBLE_VERSION`, and checks the record is unchanged.                                                                                   | Yes. Removing the `VersionError` mapping makes `open` succeed instead of failing.                         |
| A stale versionchange listener still receives invalidation                                      | `IDB10-04…` registers `onVersionChange` after the event, receives it synchronously, and a later load stays UNAVAILABLE without reopening.                                                                                                         | Yes. Removing the invalidated-handle branch or the late-listener call fails the open-count/load checks.   |
| A versionchange closes the live connection                                                      | `IDB10-04…` spies on the first DB close and calls its versionchange handler; the close is called exactly once.                                                                                                                                    | Yes. Removing `request.result.close()` leaves the close count at 0.                                       |
| The v1 layout lacks `txnDrafts`; the v2 upgrade adds it                                         | The v1 writer test and the browser fixture create v1 from all v1 stores excluding `txnDrafts`, then assert the v2 names contain it.                                                                                                               | Yes. The upgrade loop is the only creator of the missing store.                                           |
| A stale lease renewal cannot restore the version status                                         | `TASK-46: a stale renewal result cannot replace the version status` resolves a pending renewal after the upgrade and asserts the status stays `"version"` and renewal is not retried.                                                             | Yes. A lease-loss overwrite would change the status.                                                      |
| The browser two-page upgrade works                                                              | `TASK-46` Playwright case: page 1 is forced to open v1 via an init script, creates a board and sticky; page 2 opens v2; page 1 shows “View only”, page 2 reads the same snapshot and writes a second sticky that survives reload.                 | Yes. The browser test observes the visible save-state copy and the persisted nodes.                       |

## Mutants

Each mutation ran in a separate copy outside the repository.

| Change                                                     | Test                                    | Result                                                                                   |
| ---------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| Do not set `readOnlyReason = "version"` on invalidation    | `TASK-46: a v1 writer yields…`          | **Killed.** Old status stays `{kind:"local",durable:true}` instead of read-only version. |
| Remove the version checks from the pending drain           | `TASK-46: an in-flight commit/abort…`   | **Killed.** `applyTransaction` is called twice; the queued write starts.                 |
| Do not close the DB in the versionchange handler           | `IDB10-04…`                             | **Killed.** The close spy is called 0 times instead of 1.                                |
| Do not abort the abandoned upgrade request                 | `TASK-46: a blocked open is timed out…` | **Killed.** The database becomes version 2 after the late connection closes.             |
| Remove the `VersionError` → `INCOMPATIBLE_VERSION` mapping | `TASK-46: downgrade…`                   | **Killed.** `adapter.open` succeeds instead of returning INCOMPATIBLE_VERSION.           |

No mutant survived.

## Defects

No defects found.

## Rule violations

None found.

- The changes are confined to `packages/local/src` and the new `apps/demo/e2e/idb-upgrade.*` files;
  no `store.ts`, model, session or shared-client change was made by this task.
- The new `LocalBackend.prepare` and `LocalBackend.onVersionChange` are optional members of the
  existing local backend interface. `SessionStatus` already declares `"version"`.
- `createDatabaseHandle` keeps its connection, invalidation flag and listeners per backend
  instance; no module-level mutable state was added.
- No new dependency and no array index was introduced as an identity.

## Guesses

- The implementer’s retry guess is consistent with the tested behavior: a retry after a timed-out
  blocked open returns the same UNAVAILABLE failure until IndexedDB releases the abandoned request.
- The no-Web-Locks fallback is a known limit, not a verified writable-open path: without ownership,
  the old lease row can keep the reopened board read-only until the lease expires. The app uses Web
  Locks. This is recorded in Not checked.
- The 5-second timeout is the brief’s draft value and is exercised with fake timers and the
  browser fixture’s automatic old-tab close.

## Not checked

- Firefox, WebKit, and a two-tab browser upgrade without Web Locks.
- A real 5-second blocked-open wait on physical hardware and a real slow write transaction.
- The browser fixture’s old page is forced to version 1 with an init script; reloading that page in
  the fixture would still force version 1, so the “old user reloads” path is not tested there. The
  unit downgrade/upgrade paths and the new page’s reload are tested.
- A version change that occurs inside `load` after `getDb` succeeds; the adapter’s load catch maps
  such a late failure to generic UNAVAILABLE. The already-open-session path and the stale-handle
  path are tested.
- Production storage quota, multi-process server persistence and physical devices are outside this
  local-adapter check.
